import type { Ask, Site } from './site.ts'
import assert from 'node:assert/strict'
import { Buffer } from 'node:buffer'
import { readdirSync } from 'node:fs'
import { connect } from 'node:net'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { after, before, test } from 'node:test'
import { gzipSync } from 'node:zlib'
import { commit, git, Refused, startSite, tip, until } from './site.ts'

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
    // Their own.
    'POST pulls/[number]/dismiss',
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

test('an access token does what it was made for: read, or all but the account and the site', async () => {
  // ann is the site's admin.
  const made = async (scope: string, more = {}) => (await ann('POST', '/api/me/tokens', { name: scope, scope, ...more })).token as string
  const [read, write] = [await made('read'), await made('write')]
  const [reader, writer] = [site.byToken(read), site.byToken(write)]
  const wrong: string[] = []
  // MCP's calls are each asked on their own; the runners have tokens of their own.
  for (const { method, path } of [...API, ...REST].filter(e => !/^\/api\/(?:mcp|actions|actions_pipeline)\b/.test(e.path))) {
    const url = at(path, 'ann/open') + QUERY
    if (method !== 'GET' && await told(reader, method, url) !== '403 This access token can only read')
      wrong.push(`${method} ${path} by a reading one`)
    if (method !== 'GET' && /^\/api\/(?:me|auth)\b(?!\/timer)|\/tokens$/.test(path) && await told(writer, method, url) !== '403 This access token can\'t change your account or make other tokens')
      wrong.push(`${method} ${path} by a writing one`)
    if (path.startsWith('/api/admin/') && !(await told(writer, method, url)).startsWith('403'))
      wrong.push(`${method} ${path} by an admin's writing one`)
  }
  assert.deepEqual(wrong, [])
  await reader('GET', '/api/repos/ann/secret/issues')
  await writer('POST', '/api/repos/ann/secret/issues', { title: 'By a script' })
  // ben's private repository: an admin sees it, an admin's token for repositories doesn't.
  await ben('POST', '/api/repos', { owner: 'ben', name: 'diary', private: true, readme: true })
  await site.byToken(await made('all'))('GET', '/api/repos/ben/diary')
  await assert.rejects(writer('GET', '/api/repos/ben/diary'), { status: 404 })

  // git, the same: a clone with the reading one, no push; nor does Git LFS hand it anything to upload with.
  const remote = (token: string) => `${site.base.replace('//', `//ann:${token}@`)}/ann/secret.git`
  const dir = `${site.dir}/scoped`
  await git(['clone', remote(read), dir])
  await git(['commit', '--allow-empty', '-m', 'Mine'], { cwd: dir })
  await assert.rejects(git(['push', 'origin', 'main'], { cwd: dir }), /403/)
  await git(['push', remote(write), 'main'], { cwd: dir })
  const batch = (operation: string) => reader('POST', '/ann/secret.git/info/lfs/objects/batch', { operation, objects: [] })
  await batch('download')
  await assert.rejects(batch('upload'), { status: 403 })

  // An assistant is offered only what its token can do.
  const tools = async (who: Ask) => (await who('POST', '/api/mcp', { jsonrpc: '2.0', id: 1, method: 'tools/list' })).result.tools.map((t: { name: string }) => t.name) as string[]
  assert.ok((await tools(writer)).includes('create_issue'))
  assert.ok(!(await tools(reader)).includes('create_issue') && (await tools(reader)).includes('get_issue'))
})

test('an access token ends when it was said to', async () => {
  const inMs = (ms: number) => new Date(Date.now() + ms).toISOString()
  await assert.rejects(ann('POST', '/api/me/tokens', { name: 'late', expiresAt: inMs(-1000) }), { status: 400 })
  const { token } = await ann('POST', '/api/me/tokens', { name: 'short', expiresAt: inMs(2000) })
  const who = site.byToken(token)
  assert.equal((await who('GET', '/api/me')).name, 'ann')
  await until(() => who('GET', '/api/me').then(() => false, (error: Refused) => error.status === 401 && error.message.includes('expired')), 'its end')
  await assert.rejects(git(['ls-remote', `${site.base.replace('//', `//ann:${token}@`)}/ann/secret.git`]))
  await git(['ls-remote', `${site.base.replace('//', `//ann:${token}@`)}/ann/open.git`])
  await assert.rejects(ann('POST', '/api/repos/ann/open/tokens', { name: 'k', role: 'read', publicKey: 'ssh-ed25519 AAAA', expiresAt: inMs(9999) }), { status: 400 })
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

test('a body bigger than anyone needs is refused before it fills the memory, whether or not it says its size', async () => {
  const { token } = await ann('POST', '/api/me/tokens', { name: 'big' })
  const headers = { 'content-type': 'application/json' }
  /** Sent in pieces, so without a length. */
  const pieces = (body: string) => ({ duplex: 'half', body: new ReadableStream({
    start(controller) {
      for (let i = 0; i < body.length; i += 65_536)
        controller.enqueue(new TextEncoder().encode(body.slice(i, i + 65_536)))
      controller.close()
    },
  }) }) as RequestInit
  const send = async (path: string, init: RequestInit) => (await fetch(site.base + path, { method: 'POST', ...init })).status
  const big = JSON.stringify({ login: 'ann', password: 'x'.repeat(2 * 1024 * 1024) })
  assert.equal(await send('/api/auth/login', { headers, body: big }), 413)
  assert.equal(await send('/api/auth/login', { headers, ...pieces(big) }), 413)
  // One in pieces that isn't too big gets through whole, and so does what someone signed in may send.
  const issue = JSON.stringify({ title: 'In pieces', body: 'x'.repeat(60_000) })
  const mine = { ...headers, authorization: `Bearer ${token}` }
  assert.equal(await send('/api/repos/ann/open/issues', { headers: mine, ...pieces(issue) }), 200)
  assert.equal((await ann('GET', '/api/repos/ann/open/issues?q=pieces')).issues[0].title, 'In pieces')
  await commit(site.byToken(token), 'ann/open', 'main', { 'big.txt': 'x'.repeat(3 * 1024 * 1024) })
  // 50 MB of zeros in 50 KB, to the runners' endpoint.
  const proto = { 'content-type': 'application/proto', 'content-encoding': 'gzip' }
  const bomb = new Uint8Array(gzipSync(Buffer.alloc(50 * 1024 * 1024)))
  assert.equal(await send('/api/actions/runner.v1.RunnerService/Register', { headers: proto, body: bomb }), 400)
  assert.equal(await send('/api/actions/runner.v1.RunnerService/FetchTask', { headers: proto, body: bomb }), 401)
})

test('a connection goes on after a body refused before its end', async () => {
  const { hostname, port } = new URL(site.base)
  const socket = connect(Number(port), hostname)
  let got = ''
  socket.on('data', data => got += data)
  const head = (line: string, more = '') => `${line} HTTP/1.1\r\nHost: ${hostname}:${port}\r\n${more}\r\n`
  try {
    socket.write(head('POST /api/auth/login', 'Content-Type: application/json\r\nTransfer-Encoding: chunked\r\n'))
    for (let i = 0; i < 64; i++)
      socket.write(`10000\r\n${'x'.repeat(65_536)}\r\n`)
    socket.write('0\r\n\r\n')
    await until(async () => got.includes('HTTP/1.1 413'), 'the refusal')
    socket.write(head('GET /api/health'))
    await until(async () => got.includes('"ok":true'), 'the next answer')
  }
  finally {
    socket.destroy()
  }
})

test('a connection waits longer for its next request than a proxy in front would keep it', async () => {
  // Each worker's first answer still says Node's own.
  const said = await Promise.all(Array.from({ length: 24 }, async () => {
    await fetch(`${site.base}/api/health`)
    return Number(/timeout=(\d+)/.exec((await fetch(`${site.base}/api/health`)).headers.get('keep-alive') ?? '')?.[1])
  }))
  assert.ok(Math.max(...said) > 120, String(said))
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
  // A board gets its columns when it's first looked at.
  const boards = await Promise.all(Array.from({ length: 6 }, () => ann('GET', '/api/repos/ann/once/board')))
  assert.deepEqual(boards.map(b => b.columns.length), [5, 5, 5, 5, 5, 5])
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

test('a browser\'s pushes end with the session they were asked for in; a new password keeps this one\'s', async () => {
  const dan = await site.person('dan')
  const db = new DatabaseSync(join(site.dir, 'data/app.db'), { readOnly: true })
  const left = () => db.prepare(`SELECT p.endpoint FROM push_subscriptions p JOIN users u ON u.id = p.user_id WHERE u.name = 'dan' ORDER BY 1`).all().map(r => r.endpoint)
  const keys = { p256dh: 'p'.repeat(87), auth: 'a'.repeat(22) }
  // An address on the internet as written: nothing is sent there, he's told of nothing.
  const at = (name: string) => `https://1.1.1.1/${name}`
  const again = async () => {
    const r = await fetch(`${site.base}/api/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ login: 'dan', password: 'e2e-password' }) })
    const cookie = r.headers.getSetCookie().map(c => c.split(';')[0]).join('; ')
    return (method: string, path: string, body?: object) => fetch(site.base + path, { method, headers: { cookie, 'origin': site.base, 'content-type': 'application/json' }, body: body && JSON.stringify(body) }).then(r => assert.ok(r.ok, `${path} ${r.status}`))
  }
  const laptop = await again()
  const phone = await again()
  const work = await again()
  await laptop('POST', '/api/me/push', { endpoint: at('laptop'), keys })
  await phone('POST', '/api/me/push', { endpoint: at('phone'), keys })
  await work('POST', '/api/me/push', { endpoint: at('work'), keys })
  assert.deepEqual(left(), [at('laptop'), at('phone'), at('work')])
  await phone('POST', '/api/auth/logout')
  assert.deepEqual(left(), [at('laptop'), at('work')])
  await laptop('PUT', '/api/me/password', { current: 'e2e-password', password: 'another-password' })
  assert.deepEqual(left(), [at('laptop')])
  // The next one at that browser takes its pushes over.
  await ben('POST', '/api/me/push', { endpoint: at('laptop'), keys })
  assert.deepEqual(left(), [])
  await assert.rejects(dan('GET', '/api/me/sessions'), { status: 401 })
  db.close()
})

test('how an account signs in changes only for someone who gave its password within the hour, never by a token', async () => {
  const eve = await site.person('eve')
  const token = site.byToken((await eve('POST', '/api/me/tokens', { name: 'all of it' })).token)
  const email = (address: string) => ['PATCH', '/api/me', { email: `${address}@example.com` }] as const
  await eve(...email('eve2'))
  await assert.rejects(token(...email('thief')), { status: 403 })
  await assert.rejects(token('POST', '/api/me/passkeys/options'), { status: 403 })
  await assert.rejects(token('GET', '/api/me/totp'), { status: 403 })
  await assert.rejects(token('POST', '/api/me/totp', { code: '123456' }), { status: 403 })
  // The rest of it, a token may.
  await token('PATCH', '/api/me', { fullName: 'Eve', email: 'eve2@example.com' })

  const db = new DatabaseSync(join(site.dir, 'data/app.db'))
  db.exec(`PRAGMA busy_timeout = 5000; UPDATE sessions SET confirmed_at = '2026-01-01T00:00:00Z' WHERE user_id = (SELECT id FROM users WHERE name = 'eve')`)
  db.close()
  for (const [method, path, body] of [email('eve3'), ['POST', '/api/me/passkeys/options'], ['POST', '/api/me/totp', { code: '123456' }], ['GET', '/api/me/confirm']] as const)
    await assert.rejects(eve(method, path, body), { status: 403 }, path)
  await assert.rejects(eve('POST', '/api/me/confirm', { password: 'a guess at it' }), { status: 400 })
  await assert.rejects(eve(...email('eve3')), { status: 403 })
  await eve('POST', '/api/me/confirm', { password: 'e2e-password' })
  await eve(...email('eve3'))
  await eve('POST', '/api/me/passkeys/options')
})
