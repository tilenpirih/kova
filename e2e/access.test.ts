import type { Ask, Site } from './site.ts'
import assert from 'node:assert/strict'
import { readdirSync } from 'node:fs'
import { after, before, test } from 'node:test'
import { commit, git, Refused, startSite, tip } from './site.ts'

// Who gets what, asked of every endpoint a repository has: read from the files, so a new one is in here by itself.

let site: Site
let ann: Ask, ben: Ask, cat: Ask
let sha = ''

before(async () => {
  site = await startSite()
  ann = await site.person('ann')
  ben = await site.person('ben')
  cat = await site.person('cat')
  for (const name of ['secret', 'open'])
    await ann('POST', '/api/repos', { owner: 'ann', name, private: name === 'secret', readme: true })
  for (const repo of ['ann/secret', 'ann/open']) {
    await commit(ann, repo, 'work', { 'a.txt': 'a\n' }, 'main')
    await ann('POST', `/api/repos/${repo}/issues`, { title: 'One' })
    await ann('POST', `/api/repos/${repo}/pulls`, { title: 'Two', head: 'work', base: 'main' })
    await ann('POST', `/api/repos/${repo}/releases`, { tag: 'v1', title: 'One' })
    await ann('POST', `/api/repos/${repo}/labels`, { name: 'bug', color: '#d73a4a' })
    await ann('POST', `/api/repos/${repo}/collaborators`, { name: 'cat', role: 'read' })
  }
  sha = await tip(ann, 'ann/secret', 'main')
})
after(() => site.stop())

const ROOT = new URL('../server/', import.meta.url).pathname
function endpoints(folder: string, url: string) {
  return readdirSync(ROOT + folder, { recursive: true, encoding: 'utf8' }).filter(f => f.endsWith('.ts')).sort().map(file => {
    const [, path = '', method = 'get'] = /^(.*?)(?:\.(get|post|put|patch|delete))?\.ts$/.exec(file)!
    return { method: method.toUpperCase(), path: `${url}/${path}`.replace(/\/index$/, ''), file }
  })
}
const API = endpoints('api/repos/[owner]/[repo]', '/api/repos/OWNER/REPO')
const PAGES = endpoints('routes/[owner]/[repo]', '/OWNER/REPO')
const REST = endpoints('api', '/api').filter(e => !e.path.startsWith('/api/repos/[owner]'))

/** The endpoint's address in one repository, its parameters filled in with something that's there. */
function at(path: string, repo: string) {
  return path
    .replace('OWNER/REPO', repo)
    .replace('[number]', path.includes('/pulls/') ? '2' : '1')
    .replace('[sha]', sha)
    .replace('commits/[...spec]', 'commits/main')
    .replace('archive/[...spec]', 'archive/main.zip')
    .replace('raw/[...spec]', 'raw/main/README.md')
    .replace('download/[...path]', 'download/v1/a.zip')
    .replace('lfs/[...path]', 'lfs/objects/batch')
    .replace('[...page]', 'Home')
    .replace('[...name]', 'work')
    .replace('[owner]', 'ann')
    .replace(/\[(?:\.\.\.)?\w+\]/g, '1')
}
const QUERY = '?ref=main&path=README.md&spec=main&base=main&head=work&q=a'

/** What someone is told: the status, and the words where it's refused. */
async function told(who: Ask, method: string, url: string, body: unknown = {}) {
  try {
    await who(method, url, method === 'GET' ? undefined : body)
    return '200'
  }
  catch (error) {
    if (!(error instanceof Refused))
      throw error
    return `${error.status} ${error.message.replace(/^.*?: \d+ /, '')}`
  }
}

test('a private repository looks like none to everyone else, at every endpoint', async () => {
  assert.ok(API.length > 100 && PAGES.length > 5)
  for (const { method, path } of [...API, ...PAGES]) {
    for (const who of [site.anyone, ben]) {
      const hidden = await told(who, method, at(path, 'ann/secret') + QUERY)
      const none = await told(who, method, at(path, 'ann/nothing') + QUERY)
      assert.equal(hidden, none, `${method} ${path}`)
      assert.match(hidden, /^40[14]/, `${method} ${path}`)
    }
  }
  for (const path of ['', '/issues', '/issues/1', '/pull/2', '/commits/main', '/tree/main', '/settings', '/info/refs?service=git-upload-pack'])
    assert.match(await told(site.anyone, 'GET', `/ann/secret${path}`), /^40[14]/, path)
  await assert.rejects(git(['clone', `${site.base}/ann/secret.git`, `${site.dir}/no`]))
})

test('someone who may only read changes nothing of the repository\'s', async () => {
  // What a reader may do: talk, react, follow, take a copy. Anything new on this list was meant to be.
  const theirs = [
    'POST commit/[sha]/comments',
    'DELETE commit/[sha]/comments/[id]',
    'POST forks',
    'POST issues',
    'PATCH issues/[number]',
    'POST issues/[number]/comments',
    'PATCH issues/[number]/comments/[id]',
    'DELETE issues/[number]/comments/[id]',
    'PUT issues/[number]/reactions',
    'PUT issues/[number]/subscription',
    'POST markdown',
    'POST pulls',
    'PATCH pulls/[number]',
    'POST pulls/[number]/review',
    'DELETE pulls/[number]/review',
    'POST pulls/[number]/threads',
    'POST pulls/[number]/viewed',
    'PUT star',
    'DELETE star',
    'POST uploads',
    'PUT watch',
    'DELETE watch',
  ]
  const allowed: string[] = []
  for (const { method, path } of API.filter(e => e.method !== 'GET')) {
    // A merge is refused with its reason, as to someone whose checks aren't in.
    if (!/^40[34]|^409 Only people with write access/.test(await told(cat, method, at(path, 'ann/secret'), { method: 'merge', name: 'x', from: 'main' })))
      allowed.push(`${method} ${path.replace('/api/repos/OWNER/REPO', '').slice(1)}`)
  }
  assert.deepEqual(allowed.filter(e => !theirs.includes(e)), [])
})

test('without an account nothing changes, and administration is for admins', async () => {
  const allowed: string[] = []
  for (const { method, path } of REST) {
    // Signing in, the runners' and jobs' own endpoints (they have tokens of their own), and an MCP client's.
    if (/^\/api\/(?:auth|actions|actions_pipeline|mcp)\b/.test(path))
      continue
    if (method !== 'GET' && !/^40[134]/.test(await told(site.anyone, method, at(path, ''))))
      allowed.push(`${method} ${path}`)
    if (path.startsWith('/api/admin/') && !(await told(ben, method, at(path, ''))).startsWith('403'))
      allowed.push(`${method} ${path} for ben`)
  }
  assert.deepEqual(allowed, [])
})

test('no endpoint breaks on nonsense', async () => {
  const nonsense = ['?ref=--output=x&path=../../etc/passwd&spec=-x&page=1.5&q=%00', '?ref=%00&path=%ff&spec=main:&page=-1&q=[&state=x&sort=x&base=..&head=a..b', '?ref[]=a&path[]=b&spec[]=c&page=1e99&q[]=d']
  const broken: string[] = []
  for (const { method, path } of [...API, ...PAGES, ...REST].filter(e => e.method === 'GET')) {
    for (const query of nonsense) {
      if ((await told(ann, 'GET', at(path, 'ann/open') + query)).startsWith('5'))
        broken.push(`${method} ${path}${query}`)
    }
  }
  for (const { method, path } of [...API, ...REST].filter(e => !['GET', 'DELETE'].includes(e.method) && !e.path.startsWith('/api/auth/'))) {
    for (const body of [null, [], { name: {}, title: 1, body: [], tag: '../x', head: '-x', base: '\0' }]) {
      if (await ann(method, at(path, 'ann/open'), body).then(() => 200, (error: Refused) => error.status) >= 500)
        broken.push(`${method} ${path} ${JSON.stringify(body)}`)
    }
  }
  assert.deepEqual(broken, [], site.log())
  // A page that isn't there is an answer: bots asking for it don't fill the log.
  await assert.rejects(site.anyone('GET', '/wp-login.php'), { status: 404 })
  assert.doesNotMatch(site.log(), /request error/)
})

test('a name git or the database can\'t take is refused, or cleaned, never a server error', async () => {
  const repo = '/api/repos/ann/open'
  const parent = await tip(ann, 'ann/open', 'main')
  const file = { branch: 'main', parent, message: 'm', changes: [{ path: 'b.txt', content: 'x' }] }
  for (const [path, body] of [
    ['issues/1/branch', { name: 'a\0b' }],
    ['releases', { tag: 'a\0b', target: 'main', title: 't' }],
    ['contents', { ...file, newBranch: 'a\0b' }],
    ['contents', { ...file, changes: [{ path: '../b', content: 'x' }] }],
    ['wiki', { title: 'a\0b', content: 'x' }],
    ['wiki', { title: '../../etc/passwd', content: 'x' }],
  ] as const)
    await assert.rejects(ann('POST', `${repo}/${path}`, body), { status: 400 }, `${path} ${JSON.stringify(body)}`)
  await ann('POST', `${repo}/issues`, { title: 'Labelled twice', labels: [1, 1] })
  for (const query of ['issues?sort=constructor', 'pulls?sort=__proto__', 'commits?spec=main&q=%00', 'commits?spec=main&author=a%00', 'search?ref=main&q=a%00b'])
    await ann('GET', `${repo}/${query}`)
  // Someone whose name is nothing to git, and a title with what no commit message holds: both still end in a commit.
  await cat('PATCH', '/api/me', { fullName: '.' })
  await cat('POST', '/api/repos', { owner: 'cat', name: 'mine', private: false, readme: true })
  await commit(cat, 'cat/mine', 'work', { 'a.txt': 'a\n' }, 'main')
  const { number } = await cat('POST', '/api/repos/cat/mine/pulls', { title: 'One\0two', head: 'work', base: 'main' })
  await cat('POST', `/api/repos/cat/mine/pulls/${number}/merge`, { method: 'squash' })
})

test('the same thing asked for twice at the same moment is there once, and nobody gets a server error', async () => {
  await ann('POST', '/api/orgs', { name: 'team' })
  const sixAtOnce = (path: string, body: object) => Promise.all(Array.from({ length: 6 }, () => ann('POST', path, body).then(() => 200, (error: Refused) => error.status)))
  const team = { name: 'core', role: 'read', allRepos: false, members: [], repos: [] }
  for (const [path, body] of [
    ['/api/repos/ann/open/releases', { tag: 'v9', target: 'main', title: 'Nine' }],
    ['/api/repos/ann/open/releases', { tag: 'work-tag', title: 'Draft', draft: true }],
    ['/api/repos/ann/open/labels', { name: 'once', color: '#112233' }],
    ['/api/repos/ann/open/issues/1/branch', { name: 'once', from: 'main' }],
    ['/api/repos', { owner: 'ann', name: 'once', private: false, readme: true }],
    // A check before the insert loses this race now and then only: often enough to see it.
    ...Array.from({ length: 10 }, (_, i) => ['/api/orgs', { name: `once${i}` }] as const),
    ['/api/owners/team/teams', team],
  ] as const)
    assert.deepEqual((await sixAtOnce(path, body)).sort(), [200, 409, 409, 409, 409, 409], path)
  // These may be there more than once: each gets its own number or name.
  assert.deepEqual(await sixAtOnce('/api/repos/ann/open/tokens', { name: 'ci', role: 'read' }), [200, 200, 200, 200, 200, 200])
  const issues = await Promise.all(Array.from({ length: 6 }, () => ann('POST', '/api/repos/ann/open/issues', { title: 'Same' })))
  assert.equal(new Set(issues.map(i => i.number)).size, 6)
})

test('a confidential issue is there for its author, whoever is assigned and the repository\'s own people', async () => {
  const { number } = await ben('POST', '/api/repos/ann/open/issues', { title: 'A hole in it', confidential: true })
  const url = `/api/repos/ann/open/issues/${number}`
  assert.equal((await ben('GET', url)).title ?? (await ben('GET', url)).issue?.title, 'A hole in it')
  await ann('GET', url)
  for (const who of [site.anyone, cat]) {
    await assert.rejects(who('GET', url), { status: 404 })
    assert.ok(!JSON.stringify(await who('GET', '/api/repos/ann/open/issues')).includes('A hole'))
    assert.ok(!JSON.stringify(await who('GET', '/api/repos/ann/open/issues/suggest?q=hole')).includes('A hole'))
  }
})
