import type { Ask, Site } from './site.ts'
import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { commit, startSite, tip, until } from './site.ts'

// A protected branch that wants an approval: it counts only for the changes that were approved, however others get in.

let site: Site
let ann: Ask, ben: Ask, cat: Ask
const REPO = 'ann/shop'
const R = `/api/repos/${REPO}`

before(async () => {
  site = await startSite()
  ann = await site.person('ann')
  ben = await site.person('ben')
  cat = await site.person('cat')
  await ann('POST', '/api/repos', { owner: 'ann', name: 'shop', private: false, readme: true })
  await ann('POST', `${R}/collaborators`, { name: 'ben', role: 'write' })
  await commit(ann, REPO, 'main', { '.github/CODEOWNERS': '/pay/ @ann\n' })
  await ann('POST', `${R}/protection`, { pattern: 'main', pushLevel: 'maintain', mergeLevel: 'write', requiredApprovals: 1, allowForcePush: false, allowDeletion: false, requiredChecks: [], dropApprovals: true, ownersApprove: false, threadsResolved: false, upToDate: false })
})
after(() => site.stop())

const file = (path: string) => ({ [path]: `${path}\n` })
const open = async (head: string, base = 'main', who = ben) => (await who('POST', `${R}/pulls`, { title: head, head, base })).number as number
const approve = (n: number, who = ann) => who('POST', `${R}/pulls/${n}/review`, { state: 'approved' })
const look = (n: number) => ann('GET', `${R}/issues/${n}`)
const merge = (n: number, method = 'merge', who = ben) => who('POST', `${R}/pulls/${n}/merge`, { method })
async function approvals(n: number) {
  const { pullDetail } = await look(n)
  return { by: pullDetail.approvals as string[], blocked: pullDetail.blocked as string | null }
}
async function assertDropped(n: number) {
  await until(async () => !(await approvals(n)).by.length, 'the approval gone')
  assert.match((await approvals(n)).blocked!, /1 more approval/)
  await assert.rejects(merge(n), { status: 409 })
}

test('no approval, no merge; not one\'s own either', async () => {
  await commit(ben, REPO, 'first', file('a.txt'), 'main')
  const n = await open('first')
  await assert.rejects(merge(n), { status: 409 })
  await assert.rejects(approve(n, ben))
  await assert.rejects(approve(n, cat), { status: 403 })
  await approve(n)
  await merge(n)
  assert.ok((await look(n)).pull.mergedAt)
})

test('a commit after the approval drops it', async () => {
  await commit(ben, REPO, 'pushed', file('b.txt'), 'main')
  const n = await open('pushed')
  await approve(n)
  assert.deepEqual(await approvals(n), { by: ['ann'], blocked: null })
  await commit(ben, REPO, 'pushed', file('evil.txt'))
  await assertDropped(n)
})

test('so does another base that makes it more than was approved', async () => {
  await commit(ben, REPO, 'side', file('evil.txt'), 'main')
  await commit(ben, REPO, 'work', file('ok.txt'), 'side')
  const n = await open('work', 'side')
  await approve(n)
  await ben('PATCH', `${R}/pulls/${n}`, { base: 'main' })
  await assertDropped(n)
})

test('and what was committed while it was closed', async () => {
  await commit(ben, REPO, 'shut', file('c.txt'), 'main')
  const n = await open('shut')
  for (const reopen of [() => ben('PATCH', `${R}/issues/${n}`, { state: 'open' }), () => ben('POST', `${R}/issues/bulk`, { numbers: [n], state: 'open' })]) {
    await approve(n)
    await ben('PATCH', `${R}/issues/${n}`, { state: 'closed' })
    await commit(ben, REPO, 'shut', { 'evil.txt': `${Math.random()}` })
    await reopen()
    await assertDropped(n)
  }
})

test('the same changes on another base stay approved', async () => {
  await commit(ann, REPO, 'copy', file('copy.txt'), 'main')
  await commit(ben, REPO, 'same', file('same.txt'), 'main')
  const n = await open('same', 'copy')
  await approve(n)
  await ben('PATCH', `${R}/pulls/${n}`, { base: 'main' })
  assert.deepEqual(await approvals(n), { by: ['ann'], blocked: null })
})

test('a stacked one goes on to main with its approval once the one below is in', async () => {
  await commit(ben, REPO, 'low', file('low.txt'), 'main')
  await commit(ben, REPO, 'high', file('high.txt'), 'low')
  const [low, high] = [await open('low'), await open('high', 'low')]
  await approve(low)
  await approve(high)
  await merge(low)
  await ann('DELETE', `${R}/branches/low`)
  assert.equal((await look(high)).pull.base, 'main')
  assert.deepEqual(await approvals(high), { by: ['ann'], blocked: null })
})

test('a fork\'s push drops it too, and its owner can\'t merge', async () => {
  const fork = await cat('POST', `${R}/forks`, { owner: 'cat' })
  const theirs = `${fork.owner}/${fork.name}`
  await commit(cat, theirs, 'idea', file('idea.txt'), 'main')
  const n = await open('cat:idea', 'main', cat)
  await approve(n)
  await assert.rejects(merge(n, 'merge', cat), { status: 409 })
  await commit(cat, theirs, 'idea', file('evil.txt'))
  await assertDropped(n)
})

test('the owner of a file is asked for a review by themselves', async () => {
  await commit(ben, REPO, 'pay', file('pay/card.txt'), 'main')
  const { pullDetail } = await look(await open('pay'))
  assert.deepEqual(pullDetail.reviewers.map((r: { name: string, state: string }) => [r.name, r.state]), [['ann', 'waiting']])
})

test('a diff without what only spaces changed, and which files a program wrote', async () => {
  await commit(ben, REPO, 'spaces', { 'app.txt': 'one\ntwo\n', 'yarn.lock': 'a\n', 'api.gen.ts': 'a\n', '.gitattributes': '*.gen.ts linguist-generated\nyarn.lock -linguist-generated\n' }, 'main')
  await commit(ben, REPO, 'spaces2', { 'app.txt': '  one\n  two!\n', 'yarn.lock': 'b\n', 'api.gen.ts': 'b\n', 'package-lock.json': '{}\n' }, 'spaces')
  const { number } = await ben('POST', `${R}/pulls`, { title: 'Indent', head: 'spaces2', base: 'spaces' })
  for (const url of [`pulls/${number}/patch?`, 'compare/patch?base=spaces&head=spaces2', `commit/${await tip(ben, REPO, 'spaces2')}/patch?`]) {
    const all = await ben('GET', `${R}/${url}`)
    assert.match(all.patch, /^-one$/m)
    assert.deepEqual(all.generated, ['api.gen.ts', 'package-lock.json'])
    const { patch } = await ben('GET', `${R}/${url}&w=1`)
    assert.doesNotMatch(patch, /^-one$/m)
    assert.match(patch, /^\+ {2}two!$/m)
  }
})

test('merging closes the issues it says it fixes', async () => {
  const { number } = await cat('POST', `${R}/issues`, { title: 'The cart forgets' })
  await commit(ben, REPO, 'cart', file('cart.txt'), 'main')
  const n = (await ben('POST', `${R}/pulls`, { title: 'Remember the cart', body: `Fixes #${number}`, head: 'cart', base: 'main' })).number
  await approve(n)
  await merge(n, 'squash')
  await until(async () => JSON.stringify((await ann('GET', `${R}/issues?state=closed`)).issues).includes('The cart forgets'), 'the issue closed')
})
