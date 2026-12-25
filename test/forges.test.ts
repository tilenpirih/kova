import type { RemoteComment, RemoteIssue } from '../server/utils/forges.ts'
import assert from 'node:assert/strict'
import { afterEach, it } from 'node:test'
import { forgeTime, labelColor, openForge } from '../server/utils/forges.ts'
import './t.ts'

const realFetch = globalThis.fetch
afterEach(() => globalThis.fetch = realFetch)

/** fetch answering from a table of URL → [body, headers?, status?]; what it was asked, with which token. */
function serve(routes: Record<string, [unknown, Record<string, string>?, number?]>) {
  const asked: string[] = []
  globalThis.fetch = (async (input: string | URL, init?: RequestInit) => {
    const url = String(input)
    asked.push(url)
    assert.equal((init?.headers as Record<string, string>).authorization, 'Bearer t0ken')
    const route = routes[url]
    if (!route)
      return new Response('{"message":"Not Found"}', { status: 404 })
    const [body, headers, status = 200] = route
    return new Response(JSON.stringify(body), { status, headers })
  }) as typeof fetch
  return asked
}

async function all<T>(list: AsyncGenerator<T[]>) {
  const out: T[] = []
  for await (const page of list)
    out.push(...page)
  return out
}

const gh = 'https://api.github.com/repos/me/app'
const user = (login: string, id: number) => ({ login, id, html_url: `https://github.com/${login}` })

it('reads GitHub issues and pull requests across pages, forks as owner:branch', async () => {
  const asked = serve({
    [`${gh}/pulls?state=all&per_page=100`]: [[
      { number: 2, head: { ref: 'fix', label: 'me:fix', repo: { full_name: 'me/app' } }, base: { ref: 'main', sha: 'b45e', repo: { full_name: 'me/app' } }, merged_at: '2024-01-03T00:00:00Z', merge_commit_sha: 'abc' },
      { number: 3, head: { ref: 'main', label: 'bob:main', repo: { full_name: 'bob/app' } }, base: { ref: 'main', repo: { full_name: 'me/app' } }, merged_at: null, merge_commit_sha: 'test-merge', draft: true },
    ]],
    [`${gh}/issues?state=all&per_page=100&sort=created&direction=asc`]: [[
      { number: 1, title: 'Bug', body: null, user: user('bob', 7), created_at: '2024-01-01T00:00:00Z', updated_at: '2024-01-02T00:00:00Z', closed_at: null, labels: [{ name: 'bug' }], milestone: { title: 'v1' }, assignees: [user('me', 1)] },
    ], { link: `<${gh}/issues?page=2>; rel="next", <${gh}/issues?page=2>; rel="last"` }],
    [`${gh}/issues?page=2`]: [[
      { number: 2, title: 'Fix', body: 'b', user: user('me', 1), created_at: '2024-01-02T00:00:00Z', updated_at: '2024-01-03T00:00:00Z', closed_at: '2024-01-03T00:00:00Z', pull_request: {} },
      { number: 3, title: 'Fork', body: '', user: user('bob', 7), created_at: '2024-01-04T00:00:00Z', updated_at: '2024-01-04T00:00:00Z', closed_at: null, pull_request: {} },
    ], { link: '<https://elsewhere.example/steal>; rel="next"' }],
  })
  const forge = openForge({ service: 'github', url: 'https://github.com', token: 't0ken', internal: true })
  const issues: RemoteIssue[] = []
  // The token never follows a link to another host: what was read so far, then why it stopped.
  await assert.rejects(async () => {
    for await (const page of forge.issues('me/app'))
      issues.push(...page)
  }, /GitHub calls itself https:\/\/elsewhere\.example: give that as the server/)
  assert.ok(!asked.some(u => u.includes('elsewhere')))
  assert.deepEqual(issues.map(i => i.number), [1, 2, 3])
  assert.equal(issues[0]!.body, '')
  assert.deepEqual(issues[0]!.labels, ['bug'])
  assert.equal(issues[0]!.milestone, 'v1')
  assert.deepEqual(issues[0]!.author, { login: 'bob', id: '7', url: 'https://github.com/bob' })
  assert.equal(issues[0]!.pull, null)
  assert.deepEqual(issues[1]!.pull, { head: 'fix', base: 'main', baseSha: 'b45e', mergeSha: 'abc', mergedAt: '2024-01-03T00:00:00Z', mergedBy: null, draft: false })
  // A fork's branch isn't one here, and an open one's merge commit is GitHub's test merge, not a merge.
  assert.deepEqual(issues[2]!.pull, { head: 'bob:main', base: 'main', baseSha: null, mergeSha: null, mergedAt: null, mergedBy: null, draft: true })
})

it('reads GitHub comments, line comments where they were written', async () => {
  serve({
    [`${gh}/issues/comments?per_page=100&sort=created&direction=asc`]: [[
      { issue_url: `${gh}/issues/12`, user: user('bob', 7), body: 'Hi', created_at: '2024-01-01T00:00:00Z', updated_at: '2024-01-01T00:00:00Z' },
    ]],
    [`${gh}/pulls/comments?per_page=100&sort=created&direction=asc`]: [[
      { pull_request_url: `${gh}/pulls/3`, user: user('bob', 7), body: 'Typo', path: 'a.ts', line: null, original_line: 9, original_start_line: 7, side: 'LEFT', original_commit_id: 'c0ffee', commit_id: 'later', created_at: '2024-01-01T00:00:00Z', updated_at: '2024-01-01T00:00:00Z' },
      { pull_request_url: `${gh}/pulls/3`, user: null, body: 'Whole file', path: 'b.ts', line: null, original_line: null, created_at: '2024-01-01T00:00:00Z', updated_at: '2024-01-01T00:00:00Z' },
    ]],
  })
  const comments: RemoteComment[] = await all(openForge({ service: 'github', url: 'https://github.com/', token: 't0ken', internal: true }).comments('me/app', []))
  assert.equal(comments[0]!.number, 12)
  assert.equal(comments[1]!.number, 3)
  assert.deepEqual(comments[1]!.line, { path: 'a.ts', line: 9, startLine: 7, side: 'deletions', commitSha: 'c0ffee' })
  assert.equal(comments[2]!.line, undefined)
  assert.equal(comments[2]!.body, '`b.ts`\n\nWhole file')
})

it('reads reviews: who approved, what they said with it, and Gitea\'s line comments in them', async () => {
  const gt = 'https://git.example.com/api/v1/repos/me/app'
  const at = '2024-01-01T00:00:00Z'
  serve({
    [`${gh}/issues/comments?per_page=100&sort=created&direction=asc`]: [[]],
    [`${gh}/pulls/comments?per_page=100&sort=created&direction=asc`]: [[]],
    [`${gh}/pulls/3/reviews?per_page=100`]: [[
      { id: 1, user: user('bob', 7), body: '', state: 'APPROVED', submitted_at: at },
      { id: 2, user: user('bob', 7), body: '', state: 'COMMENTED', submitted_at: at },
      { id: 3, user: user('bob', 7), body: 'See above', state: 'COMMENTED', submitted_at: at },
      { id: 4, user: user('bob', 7), body: 'Mine', state: 'PENDING', submitted_at: null },
    ]],
    [`${gt}/issues/comments?limit=50`]: [[]],
    [`${gt}/pulls/3/reviews?limit=50`]: [[
      { id: 1, user: user('bob', 7), body: 'No', state: 'REQUEST_CHANGES', submitted_at: at, comments_count: 3 },
      { id: 2, user: user('bob', 7), body: '', state: 'REQUEST_REVIEW', submitted_at: at, comments_count: 0 },
    ]],
    [`${gt}/pulls/3/reviews/1/comments`]: [[
      { user: user('bob', 7), body: 'Here', path: 'a.ts', position: 9, original_position: 0, commit_id: 'c0ffee', created_at: at, updated_at: at, resolver: user('me', 1) },
      { user: user('bob', 7), body: 'And here', path: 'a.ts', position: 0, original_position: 4, commit_id: 'c0ffee', created_at: at, updated_at: at, resolver: null },
    ]],
  })
  const keys = [{ number: 1, ref: 1, pull: false }, { number: 3, ref: 3, pull: true }]
  const github = await all(openForge({ service: 'github', url: 'https://github.com', token: 't0ken', internal: true }).comments('me/app', keys))
  assert.deepEqual(github.map(c => [c.number, c.kind, c.body, c.author!.login]), [[3, 'approved', '', 'bob'], [3, undefined, 'See above', 'bob']])
  const gitea = await all(openForge({ service: 'gitea', url: 'https://git.example.com', token: 't0ken', internal: true }).comments('me/app', keys))
  assert.deepEqual(gitea.map(c => [c.kind, c.body, c.line, c.resolved]), [
    ['changes_requested', 'No', undefined, undefined],
    [undefined, 'Here', { path: 'a.ts', line: 9, startLine: null, side: 'additions', commitSha: 'c0ffee' }, true],
    [undefined, 'And here', { path: 'a.ts', line: 4, startLine: null, side: 'deletions', commitSha: 'c0ffee' }, false],
  ])
})

it('numbers GitLab merge requests after its issues and leaves out system notes', async () => {
  const p = 'https://gitlab.example.com/api/v4/projects/group%2Fsub%2Fapp'
  const glUser = { username: 'ann', id: 5, web_url: 'https://gitlab.example.com/ann' }
  serve({
    [`${p}/issues?scope=all&per_page=100&order_by=created_at&sort=asc`]: [[
      { iid: 1, title: 'One', description: 'x', author: glUser, created_at: '2024-01-01T00:00:00.123Z', updated_at: '2024-01-01T00:00:00Z', closed_at: null, labels: ['bug'], confidential: true },
      { iid: 4, title: 'Four', description: null, author: glUser, created_at: '2024-01-02T00:00:00+02:00', updated_at: '2024-01-02T00:00:00Z', closed_at: null },
    ]],
    [`${p}/merge_requests?scope=all&state=all&per_page=100&order_by=created_at&sort=asc`]: [[
      { iid: 1, title: 'MR', description: '', author: glUser, created_at: '2024-01-03T00:00:00Z', updated_at: '2024-01-03T00:00:00Z', closed_at: null, merged_at: '2024-01-04T00:00:00Z', source_branch: 'feat', target_branch: 'main', source_project_id: 1, target_project_id: 1, merge_commit_sha: null, squash_commit_sha: 'sq', merge_user: glUser },
    ]],
    [`${p}/merge_requests/1/notes?per_page=100&sort=asc&order_by=created_at`]: [[
      { body: 'added 1 commit', author: glUser, created_at: '2024-01-03T00:00:00Z', updated_at: '2024-01-03T00:00:00Z', system: true },
      { body: 'approved this merge request', author: glUser, created_at: '2024-01-03T00:00:00Z', updated_at: '2024-01-03T00:00:00Z', system: true },
      { body: 'Nit', author: glUser, created_at: '2024-01-03T00:00:00Z', updated_at: '2024-01-03T00:00:00Z', system: false, resolved: true, position: { new_path: 'a.ts', old_path: 'a.ts', new_line: null, old_line: 3, head_sha: 'h' } },
    ]],
  })
  const forge = openForge({ service: 'gitlab', url: 'https://gitlab.example.com', token: 't0ken', internal: true })
  const issues = await all(forge.issues('group/sub/app'))
  assert.deepEqual(issues.map(i => [i.number, i.ref, !!i.pull]), [[1, 1, false], [4, 4, false], [5, 1, true]])
  assert.equal(issues[0]!.confidential, true)
  assert.equal(issues[0]!.createdAt, '2024-01-01T00:00:00Z')
  assert.equal(issues[1]!.createdAt, '2024-01-01T22:00:00Z')
  // Merged: closed then, its squash commit the merge.
  assert.equal(issues[2]!.closedAt, '2024-01-04T00:00:00Z')
  assert.equal(issues[2]!.pull!.mergeSha, 'sq')
  assert.equal(issues[2]!.pull!.mergedBy!.login, 'ann')
  const comments = await all(forge.comments('group/sub/app', [{ number: 5, ref: 1, pull: true }]))
  assert.deepEqual(comments.map(c => [c.kind, c.body, c.resolved]), [['approved', '', undefined], [undefined, 'Nit', true]])
  assert.deepEqual(comments[1]!.line, { path: 'a.ts', line: 3, startLine: null, side: 'deletions', commitSha: 'h' })
})

it('waits out a rate limit and says what a refusal was', async () => {
  let calls = 0
  globalThis.fetch = (async () => ++calls === 1
    ? new Response('{}', { status: 429, headers: { 'retry-after': '0' } })
    : new Response(JSON.stringify({ login: 'me', id: 1 }))) as unknown as typeof fetch
  const forge = openForge({ service: 'gitea', url: 'https://git.example.com', token: 't0ken', internal: true })
  assert.deepEqual(await forge.me(), { login: 'me', id: '1', url: 'https://git.example.com/me' })
  globalThis.fetch = (async () => new Response('{}', { status: 401 })) as unknown as typeof fetch
  await assert.rejects(forge.me(), /Gitea refused the token/)
})

it('normalises times and colours', () => {
  assert.equal(forgeTime('2024-05-01T10:00:00.5+02:00'), '2024-05-01T08:00:00Z')
  assert.equal(forgeTime(null), null)
  assert.equal(forgeTime('nonsense'), null)
  assert.equal(labelColor('D73A4A'), '#d73a4a')
  assert.equal(labelColor('#0e8a16'), '#0e8a16')
  assert.equal(labelColor('red'), '#cfd3d7')
})

it('reads another Kova from its export, whatever a chunk cuts through', async () => {
  const kova = 'https://git.example.com'
  const ana = { id: '7', login: 'ana' }
  const line = (o: object) => `${JSON.stringify(o)}\n`
  const parts: Record<string, string> = {
    label: line({ type: 'repository', format: 1 }) + line({ type: 'label', name: 'čas', color: 'red', description: '', removeOnClose: true }),
    issue: line({ type: 'repository', format: 1 })
      + line({ type: 'issue', number: 1, title: 'Čaka žaga', body: '', author: ana, createdAt: '2026-01-01T00:00:00Z', updatedAt: 'nonsense', closedAt: null, labels: ['čas'], milestone: null, assignees: [ana], confidential: true, estimateMinutes: 30, column: 'Doing', position: 2, pull: null })
      + line({ type: 'issue', number: 2, title: 'Fix', body: '', author: null, createdAt: '2026-01-02T00:00:00Z', updatedAt: '2026-01-02T00:00:00Z', closedAt: '2026-01-03T00:00:00Z', labels: [], milestone: null, assignees: [], confidential: false, pull: { head: 'fix', base: 'main', baseSha: null, mergeSha: 'abc', mergedAt: '2026-01-03T00:00:00Z', mergedBy: ana, draft: false } }),
    release: line({ type: 'release', tag: 'v1/a', title: 'One', body: '', draft: false, prerelease: false, createdAt: '2026-01-01T00:00:00Z', author: ana, assets: [{ name: 'a b#.zip', size: 3 }] }),
  }
  globalThis.fetch = (async (input: string | URL) => {
    const url = new URL(String(input))
    if (url.pathname === '/api/me')
      return Response.json({ id: 7, name: 'ana' })
    if (url.pathname === '/api/repos') {
      const page = Number(url.searchParams.get('page'))
      return Response.json(Array.from({ length: page === 1 ? 200 : 1 }, (_, i) => ({ owner: 'acme/web', name: `r${page}-${i}`, description: '', private: true, topics: ['vue'] })))
    }
    assert.equal(url.pathname, '/api/repos/acme/web/shop/export')
    // Three bytes at a time: a letter of two is in two of them now and then.
    const bytes = new TextEncoder().encode(parts[url.searchParams.get('only')!] ?? '')
    return new Response(new ReadableStream({
      start(out) {
        for (let i = 0; i < bytes.length; i += 3)
          out.enqueue(bytes.slice(i, i + 3))
        out.close()
      },
    }))
  }) as typeof fetch
  const forge = openForge({ service: 'kova', url: kova, token: 't0ken', internal: true })
  const person = { ...ana, url: `${kova}/ana` }
  assert.deepEqual(await forge.me(), person)
  const repos = await forge.repos()
  assert.equal(repos.length, 201)
  assert.equal(repos[0]!.cloneUrl, `${kova}/acme/web/r1-0.git`)
  assert.deepEqual(await forge.labels('acme/web/shop'), [{ name: 'čas', color: '#cfd3d7', description: '', removeOnClose: true }])
  const issues = await all(forge.issues('acme/web/shop'))
  assert.deepEqual(issues.map(i => [i.number, i.ref, i.title, i.updatedAt]), [[1, 1, 'Čaka žaga', '2026-01-01T00:00:00Z'], [2, 2, 'Fix', '2026-01-02T00:00:00Z']])
  assert.deepEqual([issues[0]!.author, issues[0]!.assignees, issues[0]!.column, issues[1]!.pull!.mergedBy], [person, [person], 'Doing', person])
  assert.deepEqual((await forge.releases('acme/web/shop'))[0]!.assets, [{ name: 'a b#.zip', size: 3, url: `${kova}/acme/web/shop/releases/download/v1/a/a%20b%23.zip`, accept: '*/*' }])
})
