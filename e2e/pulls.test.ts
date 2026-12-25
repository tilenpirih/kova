import type { Ask, Site } from './site.ts'
import assert from 'node:assert/strict'
import { Buffer } from 'node:buffer'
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

test('a review counts while its author may review here, and until it\'s dismissed', async () => {
  await ann('POST', `${R}/collaborators`, { name: 'cat', role: 'write' })
  await commit(ben, REPO, 'reviewed', file('reviewed.txt'), 'main')
  const n = await open('reviewed')
  const changes = () => cat('POST', `${R}/pulls/${n}/review`, { state: 'changes_requested', body: 'Not like this' })
  const dismiss = (name: string, who = ann) => who('POST', `${R}/pulls/${n}/dismiss`, { name })
  await changes()
  await approve(n)
  assert.match((await approvals(n)).blocked!, /cat asked for changes/)
  // Its author can't, though ben writes here; cat could take it back.
  await assert.rejects(dismiss('cat', ben), { status: 403 })
  await dismiss('CAT')
  await assert.rejects(dismiss('cat'), { status: 404 })
  assert.deepEqual(await approvals(n), { by: ['ann'], blocked: null })
  const { thread } = await look(n)
  assert.ok(thread.some((c: { kind: string, dismissed: boolean }) => c.kind === 'changes_requested' && c.dismissed))
  assert.deepEqual(thread.filter((c: { kind: string }) => c.kind === 'dismissed').map((c: { author: string, source: string }) => [c.author, c.source]), [['ann', 'cat']])
  const told = async (who: Ask) => (await who('GET', '/api/notifications')).filter((x: { issue?: { number: number }, last: { kind: string } }) => x.issue?.number === n && x.last.kind === 'review_dismissed').length
  assert.deepEqual([await told(cat), await told(ann), await told(ben)], [1, 0, 0])

  // Gone from the repository: what cat wants doesn't hold it up, what cat approved doesn't let it in.
  await changes()
  assert.match((await approvals(n)).blocked!, /cat asked for changes/)
  await ann('DELETE', `${R}/collaborators/cat`)
  assert.equal((await approvals(n)).blocked, null)
  await dismiss('ann')
  await ann('POST', `${R}/collaborators`, { name: 'cat', role: 'write' })
  await approve(n, cat)
  assert.deepEqual(await approvals(n), { by: ['cat'], blocked: null })
  await ann('DELETE', `${R}/collaborators/cat`)
  assert.deepEqual((await approvals(n)).by, [])
  await assert.rejects(merge(n), { status: 409 })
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

test('someone who reviewed sees what changed since, without what the base brought', async () => {
  const changed = async (n: number, who = ann) => [...(await who('GET', `${R}/pulls/${n}/patch?since=review`)).patch.matchAll(/^diff --git a\/(\S+)/gm)].map(m => m[1])
  await commit(ben, REPO, 'twice', { 'one.txt': 'one\n', 'two.txt': 'two\n' }, 'main')
  const n = await open('twice')
  assert.equal((await look(n)).pullDetail.reviewedSha, null)
  const seen = await tip(ben, REPO, 'twice')
  await ann('POST', `${R}/pulls/${n}/review`, { state: 'changes_requested', body: 'Two is wrong', sha: seen })
  assert.equal((await look(n)).pullDetail.reviewedSha, null)
  await commit(ann, REPO, 'main', file('from-main.txt'))
  await ben('POST', `${R}/pulls/${n}/update`, { method: 'merge' })
  await commit(ben, REPO, 'twice', { 'two.txt': 'second\n' })
  await until(async () => (await look(n)).pullDetail.reviewedSha === seen, 'commits since the review')
  assert.deepEqual(await changed(n), ['two.txt'])
  // Someone without a review of it: everything.
  assert.deepEqual(await changed(n, ben), ['one.txt', 'two.txt'])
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

test('suggestions applied together are one commit, and an old encoding\'s bytes stay', async () => {
  // "č" in Windows-1250, as a program from then writes it.
  const cp1250 = Buffer.from([0xE8, 0x0A, 0x62, 0x0A]).toString('base64')
  const parent = await tip(ben, REPO, 'main')
  await ben('POST', `${R}/contents`, { branch: 'main', parent, newBranch: 'words', message: 'Words', changes: [
    { path: 'words.txt', content: 'one\ntwo\nthree\nfour\n' },
    { path: 'old.txt', content: cp1250, base64: true },
  ] })
  const n = await open('words')
  const { headSha } = (await look(n)).pullDetail
  const suggest = async (path: string, line: number, text: string, startLine?: number) =>
    (await ann('POST', `${R}/issues/${n}/comments`, { path, side: 'additions', line, startLine, body: `\`\`\`suggestion\n${text}\n\`\`\`` })).id as number
  const [first, last, over, old, foreign] = [await suggest('words.txt', 1, 'ONE\nand'), await suggest('words.txt', 4, 'FOUR', 3), await suggest('words.txt', 3, '3'), await suggest('old.txt', 2, 'c'), await suggest('old.txt', 2, 'š')]
  const apply = (comment: number | number[], who = ben) => who('POST', `${R}/pulls/${n}/suggestion`, { comment })
  await assert.rejects(apply([first!, last!], cat), { status: 403 })
  await assert.rejects(apply([last!, over!]), { status: 409 })
  await assert.rejects(apply(foreign!), { status: 409 })
  await assert.rejects(apply([first!, 999999]), { status: 400 })
  await apply([last!, old!, first!])
  const { commits } = await ben('GET', `${R}/commits?spec=words`)
  assert.equal(commits[0].subject, 'Apply 3 suggestions')
  assert.deepEqual((await ben('GET', `${R}/commit/${commits[0].sha}`)).parents, [headSha])
  assert.equal((await ben('GET', `${R}/view?spec=words/words.txt`)).blob.content, 'ONE\nand\ntwo\nFOUR\n')
  const raw = await fetch(`${site.base}/${REPO}/raw/words/old.txt`)
  assert.deepEqual([...new Uint8Array(await raw.arrayBuffer())], [0xE8, 0x0A, 0x63, 0x0A])
  // The editor in the browser would write it back as UTF-8.
  assert.equal((await ben('GET', `${R}/view?spec=words/old.txt`)).blob.foreign, true)
  const { thread } = await look(n)
  assert.deepEqual(thread.filter((c: { id: number }) => [first, last, old].includes(c.id)).map((c: { resolvedBy: string }) => c.resolvedBy), ['ben', 'ben', 'ben'])
})

test('a picture for Git LFS goes there, from the browser too, and from a fork to stay', async () => {
  const L = '/api/repos/ann/art'
  await ann('POST', '/api/repos', { owner: 'ann', name: 'art', private: false, readme: true })
  await commit(ann, 'ann/art', 'main', { '.gitattributes': '*.psd filter=lfs diff=lfs merge=lfs -text\n' })
  const { name } = await cat('POST', `${L}/forks`, { owner: 'cat' })
  const theirs = `cat/${name}`
  const bytes = Buffer.from([0, 1, 2, 0xE8])
  await cat('POST', `/api/repos/${theirs}/contents`, { branch: 'main', parent: await tip(cat, theirs, 'main'), newBranch: 'cover', message: 'Cover', changes: [{ path: 'cover.psd', content: bytes.toString('base64'), base64: true }] })
  const { patch } = await cat('GET', `/api/repos/${theirs}/commit/${await tip(cat, theirs, 'cover')}/patch`)
  assert.match(patch, /^\+oid sha256:[0-9a-f]{64}$/m)
  const { number } = await cat('POST', `${L}/pulls`, { title: 'Cover', head: 'cat:cover', base: 'main' })
  await ann('POST', `${L}/pulls/${number}/merge`, { method: 'squash' })
  await cat('DELETE', `/api/repos/${theirs}`, { confirm: theirs })
  const raw = await fetch(`${site.base}/ann/art/raw/main/cover.psd`)
  assert.deepEqual(Buffer.from(await raw.arrayBuffer()), bytes)

  // A mirror brings them too, and what's new with its next round.
  await ann('POST', '/api/repos', { owner: 'ann', name: 'art-copy', importUrl: `${site.base}/ann/art.git`, mirror: true })
  const copied = async (path: string) => Buffer.from(await (await fetch(`${site.base}/ann/art-copy/raw/main/${path}`)).arrayBuffer())
  await until(async () => (await copied('cover.psd')).equals(bytes), 'the picture copied')
  await commit(ann, 'ann/art', 'main', { 'back.psd': 'the back' })
  await ann('POST', '/api/repos/ann/art-copy/mirror', { action: 'sync' })

  // And so does a push mirror: with its first push, then a few seconds after each change.
  await ann('POST', '/api/repos', { owner: 'ann', name: 'art-pushed', private: false, readme: false })
  const { token } = await ann('POST', '/api/me/tokens', { name: 'mirror' })
  await ann('POST', `${L}/push-mirrors`, { url: `${site.base}/ann/art-pushed.git`, username: 'ann', password: token })
  assert.deepEqual((await ann('GET', `${L}/push-mirrors`)).map((m: { error: string | null }) => m.error), [null])
  const pushed = async (path: string) => Buffer.from(await (await fetch(`${site.base}/ann/art-pushed/raw/main/${path}`)).arrayBuffer())
  assert.deepEqual(await pushed('cover.psd'), bytes)
  await commit(ann, 'ann/art', 'main', { 'spine.psd': 'the spine' })
  await until(async () => (await pushed('spine.psd')).toString() === 'the spine', 'the new picture pushed on')

  // Its own copy, not the source's.
  await ann('DELETE', L, { confirm: 'ann/art' })
  assert.equal((await copied('back.psd')).toString(), 'the back')
})

test('merging closes the issues it says it fixes', async () => {
  const { number } = await cat('POST', `${R}/issues`, { title: 'The cart forgets' })
  await commit(ben, REPO, 'cart', file('cart.txt'), 'main')
  const n = (await ben('POST', `${R}/pulls`, { title: 'Remember the cart', body: `Fixes #${number}`, head: 'cart', base: 'main' })).number
  await approve(n)
  await merge(n, 'squash')
  await until(async () => JSON.stringify((await ann('GET', `${R}/issues?state=closed`)).issues).includes('The cart forgets'), 'the issue closed')
})

test('a repository says how its pull requests merge, and their branches go with it', async () => {
  const S = '/api/repos/ann/ways'
  await ann('POST', '/api/repos', { owner: 'ann', name: 'ways', private: false, readme: true })
  await ann('POST', `${S}/collaborators`, { name: 'ben', role: 'write' })
  const pull = async (head: string, base = 'main') => {
    await commit(ben, 'ann/ways', head, file(`${head}.txt`), base)
    return (await ben('POST', `${S}/pulls`, { title: `Add ${head}`, head, base })).number as number
  }
  const branches = async () => (await ann('GET', S)).branches as string[]
  const last = async () => (await ann('GET', `${S}/commits?ref=main`)).commits[0] as { sha: string, subject: string }

  await assert.rejects(ben('PATCH', S, { mergeMethods: ['squash'] }), { status: 403 })
  await assert.rejects(ann('PATCH', S, { mergeMethods: [] }), { status: 400 })
  await ann('PATCH', S, { mergeMethods: ['squash', 'rebase'], deleteMerged: true })

  // Of two people's commits one that says so, by the way the repository prefers; the branch goes.
  const one = await pull('one')
  await commit(ann, 'ann/ways', 'one', file('more.txt'))
  await assert.rejects(ben('POST', `${S}/pulls/${one}/merge`, { method: 'merge' }), { status: 409 })
  const { message } = await ben('GET', `${S}/pulls/${one}/merge-message`)
  assert.equal(message, `Add one (#${one})\n\n* Change one.txt\n* Change more.txt\n\nCo-authored-by: ann <ann@example.com>\n`)
  await ben('POST', `${S}/pulls/${one}/merge`, {})
  assert.equal((await last()).subject, `Add one (#${one})`)
  assert.deepEqual(await branches(), ['main'])

  // One that others are built on stays, until they're in too.
  const two = await pull('two')
  const three = await pull('three', 'two')
  await ben('POST', `${S}/pulls/${two}/merge`, { message: 'In my own words\n\nAnd why.\n' })
  assert.equal((await last()).subject, 'In my own words')
  assert.deepEqual(await branches(), ['main', 'three', 'two'])
  const refs = async () => Object.fromEntries((await ann('GET', `${S}/refs`)).map((r: { name: string, merged: number | null }) => [r.name, r.merged]))
  assert.deepEqual(await refs(), { main: null, two, three: null })
  await ben('POST', `${S}/pulls/${three}/merge`, { method: 'rebase' })
  assert.deepEqual(await branches(), ['main', 'two'])
})

test('a commit goes onto another branch or is taken out again, and says where it is', async () => {
  const S = '/api/repos/ann/picks'
  await ann('POST', '/api/repos', { owner: 'ann', name: 'picks', private: false, readme: true })
  await ann('POST', `${S}/collaborators`, { name: 'ben', role: 'write' })
  const first = await tip(ann, 'ann/picks', 'main')
  await commit(ann, 'ann/picks', 'release', file('release.txt'), 'main')
  await commit(ben, 'ann/picks', 'fix', file('fix.txt'), 'main')
  const { number } = await ben('POST', `${S}/pulls`, { title: 'The fix', head: 'fix', base: 'main' })
  await ann('POST', `${S}/pulls/${number}/merge`, { method: 'merge' })
  const fix = await tip(ann, 'ann/picks', 'fix')
  const at = async (sha: string) => {
    const p = await cat('GET', `${S}/commit/${sha}/places`)
    // The default branch, then the oldest: here all of one second or two.
    const [main, ...others] = p.branches
    return [[main, ...others.sort()], p.tags, p.pull?.number ?? null]
  }
  // Its own pull request, whether it's the merge or one of the commits; what was there before has none.
  assert.deepEqual(await at(fix), [['main', 'fix'], [], number])
  assert.deepEqual(await at(await tip(ann, 'ann/picks', 'main')), [['main'], [], number])
  assert.deepEqual(await at(first), [['main', 'fix', 'release'], [], null])

  const apply = (who: Ask, sha: string, body: object) => who('POST', `${S}/commit/${sha}/apply`, body)
  await assert.rejects(apply(cat, fix, { how: 'pick', branch: 'release' }), { status: 403 })
  await assert.rejects(apply(ben, first, { how: 'pick', branch: 'release' }), { status: 400 })
  const picked = await apply(ben, fix, { how: 'pick', branch: 'release' })
  assert.equal(picked.branch, 'release')
  assert.deepEqual((await ann('GET', `${S}/commits?ref=release`)).commits.map((c: { subject: string }) => c.subject).slice(0, 2), ['Change fix.txt', 'Change release.txt'])
  await assert.rejects(apply(ben, fix, { how: 'pick', branch: 'release' }), { status: 400 })

  // A protected branch takes it by a pull request.
  await ann('POST', `${S}/protection`, { pattern: 'main', pushLevel: 'admin', mergeLevel: 'write', requiredApprovals: 0, allowForcePush: false, allowDeletion: false })
  const merge = await tip(ann, 'ann/picks', 'main')
  await assert.rejects(apply(ben, merge, { how: 'revert', branch: 'main' }), { status: 403 })
  const { branch } = await apply(ben, merge, { how: 'revert', branch: 'main', newBranch: 'undo-it' })
  const { commits } = await ann('GET', `${S}/commits?ref=${branch}`)
  assert.equal(commits[0].subject, `Revert "${commits[1].subject}"`)
})
