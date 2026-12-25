import type { Ask, Site } from './site.ts'
import assert from 'node:assert/strict'
import { Buffer } from 'node:buffer'
import { after, before, test } from 'node:test'
import { commit, git, startSite, tip, until } from './site.ts'

// A repo's way out: everything but the code as one file, which another Kova (here the same one) reads to bring it over.

let site: Site
let ann: Ask, ben: Ask, cat: Ask
const R = '/api/repos/ann/shop'
// A picture's first bytes are enough: nothing here draws it.
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64')

before(async () => {
  site = await startSite()
  ann = await site.person('ann')
  ben = await site.person('ben')
  cat = await site.person('cat')
  await ann('POST', '/api/repos', { owner: 'ann', name: 'shop', description: 'Things to buy', private: false, readme: true })
  await ann('POST', `${R}/collaborators`, { name: 'ben', role: 'write' })
})
after(() => site.stop())

const lines = (text: string) => text.trim().split('\n').map(line => JSON.parse(line)) as Record<string, any>[]
const exported = async (who: Ask, repo = 'ann/shop', only = '') => lines(await who('GET', `/api/repos/${repo}/export${only && `?only=${only}`}`))

/** A picture as the editor uploads one: its address. */
async function upload(token: string) {
  const form = new FormData()
  form.set('file', new Blob([PNG], { type: 'image/png' }), 'a.png')
  const r = await fetch(`${site.base}${R}/uploads`, { method: 'POST', headers: { authorization: `Bearer ${token}` }, body: form })
  assert.equal(r.status, 200)
  return (await r.json()).url as string
}

test('an export has everything someone may see, and a migration from it makes the same repository', async () => {
  const { token } = await ann('POST', '/api/me/tokens', { name: 'move' })
  assert.equal((await ann('GET', '/api/me')).name, 'ann')
  await ann('POST', `${R}/labels`, { name: 'bug', color: '#d73a4a', description: 'Broken' })
  await ann('POST', `${R}/labels`, { name: 'doing', color: '#0e8a16', removeOnClose: true })
  const labels = await ann('GET', `${R}/labels`)
  await ann('POST', `${R}/milestones`, { title: 'Opening', dueOn: '2027-01-31' })
  const board = await ann('GET', `${R}/board`)
  const column = board.columns.at(-1)
  const picture = await upload(token)

  const issue = (await ben('POST', `${R}/issues`, { title: 'The till – jams', body: `Look:\n\n![till](${picture})`, labels: labels.filter((l: { name: string }) => l.name === 'bug').map((l: { id: number }) => l.id), assignees: ['ann'], columnId: column.id })).number
  await ann('PATCH', `${R}/issues/${issue}`, { estimateMinutes: 90 })
  await ann('POST', `${R}/issues/${issue}/comments`, { body: 'Oiled it, @ben' })
  await ann('POST', `${R}/issues/${issue}/time`, { action: 'add', seconds: 1800, note: 'oil' })
  await ben('POST', `${R}/issues/${issue}/time`, { action: 'add', seconds: 3600 })
  await ann('PATCH', `${R}/issues/${issue}`, { state: 'closed' })
  const hidden = (await ann('POST', `${R}/issues`, { title: 'The safe\'s code', confidential: true })).number

  await commit(ben, 'ann/shop', 'door', { 'door.txt': 'open\n' }, 'main')
  const pull = (await ben('POST', `${R}/pulls`, { title: 'A door', head: 'door', base: 'main' })).number
  const sha = await tip(ann, 'ann/shop', 'door')
  await ann('POST', `${R}/issues/${pull}/comments`, { body: 'Which way?', path: 'door.txt', line: 1, side: 'additions', commitSha: sha })
  await ann('POST', `${R}/pulls/${pull}/threads`, { path: 'door.txt', side: 'additions', line: 1, commitSha: sha, resolved: true })
  await ann('POST', `${R}/pulls/${pull}/review`, { state: 'approved', body: 'Come in' })
  await ann('POST', `${R}/pulls/${pull}/merge`, { method: 'merge' })
  await commit(ben, 'ann/shop', 'window', { 'window.txt': 'light\n' }, 'main')
  const open = (await ben('POST', `${R}/pulls`, { title: 'A window', head: 'window', base: 'main' })).number
  await ann('POST', `${R}/pulls/${open}/review`, { state: 'approved' })
  const release = await ann('POST', `${R}/releases`, { tag: 'v1/first', title: 'One', body: 'It opens' })
  const asset = await fetch(`${site.base}${R}/releases/${release.id}/assets?name=a%20b.zip`, { method: 'PUT', headers: { authorization: `Bearer ${token}` }, body: 'zip' })
  assert.equal(asset.status, 200)

  // Strangers get no file, readers no more than the pages show them.
  await assert.rejects(site.anyone('GET', `${R}/export`), { status: 401 })
  const all = await exported(ann)
  assert.deepEqual(all[0], { ...all[0], type: 'repository', format: 1, site: site.base, owner: 'ann', name: 'shop', private: false })
  const count = (list: Record<string, unknown>[], type: string) => list.filter(l => l.type === type).length
  assert.deepEqual([count(all, 'issue'), count(all, 'time'), count(all, 'release')], [4, 2, 1])
  assert.ok(!JSON.stringify(all).includes('@example.com'), 'no email addresses')
  const reader = await exported(cat)
  assert.deepEqual([count(reader, 'issue'), count(reader, 'time')], [3, 0])
  assert.ok(!JSON.stringify(reader).includes('safe'))
  assert.deepEqual(new Set((await exported(ann, 'ann/shop', 'label')).map(l => l.type)), new Set(['repository', 'label']))

  // To an organization here, as from anywhere else.
  await ann('POST', '/api/orgs', { name: 'mall' })
  const source = { service: 'kova', url: site.base, token }
  const seen = await ann('POST', '/api/imports/repos', source)
  assert.deepEqual(seen.repos.map((r: { fullName: string }) => r.fullName), ['ann/shop'])
  await ann('POST', '/api/imports', { ...source, owner: 'mall', repos: ['ann/shop'] })
  const done = await until(async () => {
    const [i] = await ann('GET', '/api/imports')
    return ['done', 'failed'].includes(i.status) && i
  }, 'the migration')
  assert.equal(done.error, null)
  assert.match(done.warnings, /^1\.0 h tracked by ben, who has no account here\n$/)

  const copy = await exported(ann, 'mall/shop')
  const by = (list: Record<string, any>[], number: number) => list.find(l => l.type === 'issue' && l.number === number)!
  const same = ({ body, author, assignees, pull, ...rest }: Record<string, any>) => ({ ...rest, pull: pull && { ...pull, mergedBy: null } })
  for (const n of [issue, hidden, pull, open])
    assert.deepEqual(same(by(copy, n)), same(by(all, n)), `#${n}`)
  for (const type of ['label', 'milestone', 'column'])
    assert.deepEqual(copy.filter(l => l.type === type), all.filter(l => l.type === type))
  // Ann moved it, so what's hers stays hers; ben's words say whose they were.
  assert.equal(by(copy, issue).author, null)
  assert.match(by(copy, issue).body, new RegExp(`^\\*Originally by \\[ben\\]\\(${site.base}/ben\\) on `))
  assert.deepEqual(by(copy, issue).assignees.map((a: { login: string }) => a.login), ['ann'])
  assert.deepEqual(copy.filter(l => l.type === 'time').map(e => [e.user.login, e.seconds, e.note]), [['ann', 1800, 'oil']])

  const said = (list: Record<string, any>[]) => list.filter(l => l.type === 'comment').map(c => [c.number, c.kind, c.line?.path, c.resolved])
  assert.deepEqual(said(copy), said(all))
  assert.ok(said(copy).some(c => c[1] === 'merged') && said(copy).some(c => c[3] === true))
  const here = await ann('GET', `/api/repos/mall/shop/issues/${open}`)
  assert.deepEqual(here.pullDetail.approvals, [], 'an approval from elsewhere merges nothing here')

  // The picture and the release's file are copies of its own.
  const shown = /\/mall\/shop\/uploads\/[\w-]{16}\.png/.exec(by(copy, issue).body)![0]
  await ann('DELETE', R, { confirm: 'ann/shop' })
  assert.deepEqual(Buffer.from(await (await fetch(site.base + shown)).arrayBuffer()), PNG)
  assert.equal(await (await fetch(`${site.base}/mall/shop/releases/download/v1/first/a%20b.zip`)).text(), 'zip')
  assert.ok((await git(['ls-remote', `${site.base}/mall/shop.git`, 'refs/heads/window'])).length)
})
