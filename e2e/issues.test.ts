import type { Ask, Site } from './site.ts'
import assert from 'node:assert/strict'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { after, before, test } from 'node:test'
import { startSite, until } from './site.ts'

// What keeps an open tracker in order: a conversation locked, issues on top of the list, spam deleted.

let site: Site
let ann: Ask, ben: Ask, cat: Ask
const R = '/api/repos/ann/shop'
const open = async (who: Ask, title: string, more = {}) => (await who('POST', `${R}/issues`, { title, ...more })).number as number

before(async () => {
  site = await startSite()
  ann = await site.person('ann')
  ben = await site.person('ben')
  cat = await site.person('cat')
  await ann('POST', '/api/repos', { owner: 'ann', name: 'shop', private: false, readme: true })
  await ann('POST', `${R}/collaborators`, { name: 'ben', role: 'write' })
})
after(() => site.stop())

test('a locked conversation goes on only among those who can write', async () => {
  const n = await open(cat, 'You are all wrong')
  const { id } = await cat('POST', `${R}/issues/${n}/comments`, { body: 'Very' })
  await assert.rejects(cat('PATCH', `${R}/issues/${n}`, { locked: true }), { status: 403 })
  await ben('PATCH', `${R}/issues/${n}`, { locked: true })
  for (const [method, path, body] of [
    ['POST', '/comments', { body: 'And another thing' }],
    ['PATCH', `/comments/${id}`, { body: 'Even more' }],
    ['PUT', '/reactions', { emoji: '👎', on: true }],
    ['PATCH', '', { title: 'Still wrong' }],
  ] as const)
    await assert.rejects(cat(method, `${R}/issues/${n}${path}`, body), { status: 403 }, `${method} ${path}`)
  await ben('POST', `${R}/issues/${n}/comments`, { body: 'Noted' })
  const seen = await cat('GET', `${R}/issues/${n}`)
  assert.deepEqual([seen.locked, seen.canEdit, seen.thread.map((c: { kind: string }) => c.kind)], [true, false, ['comment', 'locked', 'comment']])
  await ben('PATCH', `${R}/issues/${n}`, { locked: false })
  await cat('POST', `${R}/issues/${n}/comments`, { body: 'Sorry' })
})

test('three issues are pinned to the list as it opens, a confidential one only to those who see it', async () => {
  const [a, b, c, d] = [await open(ann, 'Read me first'), await open(ann, 'The plan'), await open(ann, 'The safe', { confidential: true }), await open(ann, 'One more')]
  const pin = (n: number, pinned = true) => ben('PATCH', `${R}/issues/${n}`, { pinned })
  for (const n of [b, a, c])
    await pin(n)
  await assert.rejects(pin(d), { status: 409 })
  const pinned = async (who: Ask, query = '') => (await who('GET', `${R}/issues${query}`)).pinned.map((i: { number: number }) => i.number).sort()
  assert.deepEqual(await pinned(ann, '?state=open'), [a, b, c])
  assert.deepEqual(await pinned(cat), [a, b])
  assert.deepEqual(await pinned(ann, '?q=plan'), [])
  await pin(b, false)
  await pin(d)
  assert.deepEqual(await pinned(ann), [a, c, d])
})

test('a deleted issue is gone with all of it, and its number with it', async () => {
  const n = await open(cat, 'Cheap watches')
  await ben('POST', `${R}/issues/${n}/time`, { action: 'add', seconds: 60 })
  await ben('POST', `${R}/issues/${n}/comments`, { body: 'Spam' })
  for (const who of [cat, ben])
    await assert.rejects(who('DELETE', `${R}/issues/${n}`), { status: 403 })
  await ann('DELETE', `${R}/issues/${n}`)
  await assert.rejects(ann('GET', `${R}/issues/${n}`), { status: 404 })
  assert.ok(!JSON.stringify([await ann('GET', '/api/time'), await ann('GET', '/api/activity'), await ann('GET', '/api/notifications')]).includes('Cheap watches'))
  assert.equal(await open(cat, 'A real one'), n + 1)
  const audit = JSON.stringify(await ann('GET', '/api/admin/audit'))
  assert.ok(audit.includes('repo.issue_deleted') && audit.includes('Cheap watches'))
  // Its commits stay, so a pull request does.
  await ben('POST', `${R}/contents`, { branch: 'main', newBranch: 'x', parent: (await ann('GET', `${R}/commits?ref=main`)).commits[0].sha, message: 'x', changes: [{ path: 'x', content: 'x' }] })
  const pull = (await ben('POST', `${R}/pulls`, { title: 'x', head: 'x', base: 'main' })).number
  await assert.rejects(ann('DELETE', `${R}/issues/${pull}`), { status: 400 })
})

test('a time report has every entry, a page at a time', async () => {
  const n = await open(ben, 'A long year')
  await ben('POST', `${R}/issues/${n}/time`, { action: 'add', seconds: 3600 })
  const db = new DatabaseSync(join(site.dir, 'data/app.db'))
  db.exec('PRAGMA busy_timeout = 5000')
  // All at the same second: the order still has to be one order.
  db.exec(`INSERT INTO time_entries (issue_id, user_id, started_at, seconds)
    WITH RECURSIVE k(n) AS (SELECT 1 UNION ALL SELECT n + 1 FROM k WHERE n < 2500)
    SELECT t.issue_id, t.user_id, '2026-01-05T08:00:00.000Z', 3600 FROM time_entries t, k WHERE t.issue_id = (SELECT max(issue_id) FROM time_entries)`)
  db.close()
  const pages = [await ben('GET', '/api/time'), await ben('GET', '/api/time?page=2'), await ben('GET', '/api/time?page=3')]
  assert.deepEqual(pages.map(p => p.length), [2000, 501, 0])
  assert.equal(new Set(pages.flat().map((e: { id: number }) => e.id)).size, 2501)
})

test('a long conversation comes in parts: its start, its end, and from the comment a link goes to', async () => {
  const n = await open(ann, 'A long one')
  const { id } = await ann('POST', `${R}/issues/${n}/comments`, { body: 'Comment 1' })
  const db = new DatabaseSync(join(site.dir, 'data/app.db'))
  db.exec('PRAGMA busy_timeout = 5000')
  db.exec(`WITH RECURSIVE n(i) AS (SELECT 2 UNION ALL SELECT i + 1 FROM n WHERE i < 200)
    INSERT INTO comments (issue_id, author_id, body, created_at, kind) SELECT c.issue_id, c.author_id, 'Comment ' || i, c.created_at, 'comment' FROM n, comments c WHERE c.id = ${id}`)
  db.close()
  const see = async (query: string) => {
    const { thread, hidden } = await cat('GET', `${R}/issues/${n}${query}`)
    return { hidden, texts: thread.map((c: { source: string }) => Number(c.source.slice(8))) as number[], ids: thread.map((c: { id: number }) => c.id) as number[], drawn: thread.every((c: { html: string }) => c.html.includes('Comment')) }
  }
  const whole = await see('')
  assert.deepEqual([whole.hidden, whole.texts.length, whole.drawn], [0, 200, true])
  const part = await see('?last=100')
  assert.deepEqual([part.hidden, part.texts, part.drawn], [90, [...whole.texts.slice(0, 10), ...whole.texts.slice(100)], true])
  const linked = await see(`?last=100&from=${whole.ids[59]}`)
  assert.deepEqual([linked.hidden, linked.texts[10]], [49, 60])
  assert.equal((await see('?last=1000')).hidden, 0)
})

test('a mention stays one until it\'s read, and notifications are looked through by reason and repository', async () => {
  await ben('PUT', `${R}/watch`)
  const [n, other] = [await open(ann, 'Which colour'), await open(ann, 'Another thing')]
  const say = (body: string) => ann('POST', `${R}/issues/${n}/comments`, { body })
  const numbers = async (query: string) => (await ben('GET', `/api/notifications${query}`)).map((i: { issue: { number: number } | null }) => i.issue?.number)
  await say('@ben please choose')
  await say('No hurry')
  assert.ok((await numbers('?reason=mention')).includes(n))
  assert.ok(!(await numbers('?reason=watching')).includes(n))
  assert.ok((await numbers('?repo=ann/shop')).includes(n))
  assert.deepEqual([await numbers('?repo=ann/nothing'), await ben('GET', '/api/notifications/repos')], [[], ['ann/shop']])
  await ben('PATCH', '/api/notifications', { reason: 'mention' })
  assert.deepEqual([(await numbers('')).includes(n), (await numbers('')).includes(other)], [false, true])
  await say('Blue then')
  assert.ok((await numbers('?reason=watching')).includes(n))
})

test('a mentioned team hears of it, when someone who may calls it', async () => {
  const dan = await site.person('dan')
  await ann('POST', '/api/orgs', { name: 'acme' })
  await ann('POST', '/api/owners/acme/members', { name: 'ben', role: 'member' })
  await ann('POST', '/api/owners/acme/members', { name: 'cat', role: 'member' })
  await ann('POST', '/api/owners/acme/teams', { name: 'Back end', role: 'write', allRepos: true, members: ['ben', 'cat'], repos: [] })
  await ann('POST', '/api/repos', { owner: 'acme', name: 'api', private: false, readme: true })
  const { number } = await ann('POST', '/api/repos/acme/api/issues', { title: 'Slow' })
  const heard = async (who: Ask) => (await who('GET', '/api/notifications')).filter((n: { repo: string }) => n.repo === 'api').map((n: { reason: string }) => n.reason)
  const say = (who: Ask, body: string) => who('POST', `/api/repos/acme/api/issues/${number}/comments`, { body })
  await say(dan, 'Hey @acme/back-end, faster!')
  await say(ann, 'Like `@acme/back-end`, or @acme/front-end?')
  assert.deepEqual([await heard(ben), await heard(cat)], [[], []])
  await say(ann, 'Can you look, @acme/back-end?')
  await until(async () => (await heard(cat)).length, 'the notification')
  assert.deepEqual([await heard(ben), await heard(cat)], [['mention'], ['mention']])
})

test('an issue has a day it is due, and its tasks show how far it is', async () => {
  const n = await open(cat, 'Move the shelves', { body: '- [x] empty them\n- [ ] carry them', dueOn: '2030-01-02' })
  const row = async () => (await ann('GET', `${R}/issues?state=all&q=shelves`)).issues[0] as { dueOn: string | null, tasks: object }
  // A stranger's isn't theirs to plan.
  assert.deepEqual(await row().then(i => [i.dueOn, i.tasks]), [null, { done: 1, total: 2 }])
  await assert.rejects(cat('PATCH', `${R}/issues/${n}`, { dueOn: '2030-01-02' }), { status: 403 })
  await assert.rejects(ben('PATCH', `${R}/issues/${n}`, { dueOn: '2030-02-30' }), { status: 400 })
  await ben('PATCH', `${R}/issues/${n}`, { dueOn: '2030-01-02' })
  await ben('PATCH', `${R}/issues/${n}`, { dueOn: '2030-01-02' })
  assert.equal((await row()).dueOn, '2030-01-02')
  await open(ann, 'Later', { dueOn: '2031-01-01' })
  await open(ann, 'Whenever')
  assert.deepEqual((await ann('GET', `${R}/issues?sort=due`)).issues.map((i: { title: string }) => i.title).slice(0, 2), ['Move the shelves', 'Later'])
  await ben('PATCH', `${R}/issues/${n}`, { dueOn: null })
  const { thread } = await cat('GET', `${R}/issues/${n}`)
  assert.deepEqual(thread.map((c: { kind: string, source: string }) => [c.kind, c.source]), [['due', '2030-01-02'], ['due', '']])
})
