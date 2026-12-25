import assert from 'node:assert/strict'
import { Buffer } from 'node:buffer'
import { createHash } from 'node:crypto'
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { it } from 'node:test'
import { commitFiles, gitInit, updateRef } from '../server/utils/git.ts'
import { lfsClean, lfsObjectPath, lfsPaths, lfsPointers, lfsToken, linkLfsObject, parseLfsPointer, readLfsToken } from '../server/utils/lfs.ts'
import { fetchLfs, sendCopyLfs, sendLfs } from '../server/utils/lfsFetch.ts'
import './t.ts'

const OID = `${'a'.repeat(62)}bc`

it('pointer files: the object they stand for; anything else is no pointer', () => {
  assert.deepEqual(parseLfsPointer(`version https://git-lfs.github.com/spec/v1\noid sha256:${OID}\nsize 12345\n`), { oid: OID, size: 12345 })
  for (const other of ['hello\n', `version https://git-lfs.github.com/spec/v1\noid sha256:${OID.slice(1)}\nsize 1\n`, `x${'y'.repeat(300)}`])
    assert.equal(parseLfsPointer(other), undefined)
  assert.equal(lfsObjectPath('/r.git', OID), `/r.git/lfs/objects/aa/aa/${OID}`)
})

it('tokens: for one repo, until they expire', () => {
  const token = lfsToken(7, 3, true, 0)
  assert.deepEqual(readLfsToken(`LFS ${token}`, 3, 1000), { userId: 7, upload: true })
  assert.deepEqual(readLfsToken(`LFS ${lfsToken(7, 3, false, 0)}`, 3, 1000), { userId: 7, upload: false })
  assert.equal(readLfsToken(`LFS ${token}`, 4, 1000), undefined)
  assert.equal(readLfsToken(`Bearer ${token}`, 3, 1000), undefined)
  assert.equal(readLfsToken(`LFS ${token}`, 3, 3600_000), undefined)
  assert.equal(readLfsToken(undefined, 3), undefined)
})

it('files committed here: what .gitattributes gives to LFS is kept there, and found again among new commits', async () => {
  const root = mkdtempSync(join(tmpdir(), 'kova-lfs-'))
  try {
    const [dir, other] = [join(root, 'a.git'), join(root, 'b.git')]
    await gitInit(dir)
    const me = { name: 'Ann', email: 'ann@example.com' }
    const first = await commitFiles(dir, null, [{ path: '.gitattributes', content: '*.psd filter=lfs diff=lfs merge=lfs -text\n' }, { path: 'art/.gitattributes', content: '*.txt filter=lfs\n' }], 'One', me)
    await updateRef(dir, 'refs/heads/main', first, '')
    assert.deepEqual([...await lfsPaths(dir, first, ['a.psd', 'a.txt', 'art/ž b.txt'])], ['a.psd', 'art/ž b.txt'])

    const pointer = String(await lfsClean(dir, Buffer.from([0, 1, 2])))
    const { oid, size } = parseLfsPointer(pointer)!
    assert.equal(size, 3)
    assert.deepEqual([...readFileSync(lfsObjectPath(dir, oid))], [0, 1, 2])
    // Neither a pointer nor an empty file is one more object.
    assert.equal(await lfsClean(dir, pointer), pointer)
    assert.equal(await lfsClean(dir, ''), '')

    const second = await commitFiles(dir, first, [{ path: 'a.psd', content: pointer }, { path: 'b.txt', content: 'small\n' }], 'Two', me)
    assert.deepEqual(await lfsPointers(dir, [second, '--not', '--branches']), [{ oid, size: 3 }])
    await linkLfsObject(dir, other, oid)
    await linkLfsObject(dir, other, oid)
    assert.deepEqual([...readFileSync(lfsObjectPath(other, oid))], [0, 1, 2])
    await updateRef(dir, 'refs/heads/main', second, first)
    assert.deepEqual(await lfsPointers(dir, [second, '--not', '--branches']), [])
  }
  finally {
    rmSync(root, { recursive: true, force: true })
  }
})

it('from another server: what it has, through its redirects, and nothing that isn\'t what was asked for', async () => {
  const root = mkdtempSync(join(tmpdir(), 'kova-lfs-'))
  const of = (text: string) => ({ oid: createHash('sha256').update(text).digest('hex'), size: text.length, text })
  const [good, moved, gone, wrong, long] = [of('good'), of('moved'), of('gone'), of('wrong'), of('long')]
  const asked: string[] = []
  const base = { main: '', store: '' }
  const serve = () => createServer((req, res) => {
    asked.push(`${req.method} ${req.url} ${req.headers.authorization ?? '-'}`)
    const at = (path: string) => ({ actions: { download: { href: `${base.main}${path}`, header: { 'X-Key': 'k' } } } })
    if (req.url === '/a/b.git/info/lfs/objects/batch') {
      res.end(JSON.stringify({ objects: [
        { oid: good.oid, ...at('/good') },
        { oid: moved.oid, ...at('/moved') },
        { oid: gone.oid, error: { code: 404, message: 'gone' } },
        { oid: wrong.oid, ...at('/wrong') },
        { oid: long.oid, ...at('/long') },
        // Never asked for.
        { oid: OID, ...at('/good') },
      ] }))
    }
    else if (req.url === '/moved') {
      res.writeHead(302, { location: `${base.store}/stored` }).end()
    }
    else {
      res.end({ '/good': 'good', '/stored': 'moved', '/wrong': 'wrOng', '/long': 'longer than it said' }[req.url!])
    }
  })
  const [main, store] = [serve(), serve()]
  try {
    await Promise.all([main, store].map(s => new Promise<void>(resolve => s.listen(0, '127.0.0.1', resolve))))
    const address = (server: typeof main) => `http://127.0.0.1:${(server.address() as { port: number }).port}`
    Object.assign(base, { main: address(main), store: address(store) })
    const url = `${base.main}/a/b`
    const remote = { internal: true, auth: { username: 'ann', password: 'pw' } }
    assert.equal(await fetchLfs(root, url, [good, moved, gone], remote), 1)
    assert.equal(readFileSync(lfsObjectPath(root, good.oid), 'utf8'), 'good')
    assert.equal(readFileSync(lfsObjectPath(root, moved.oid), 'utf8'), 'moved')
    assert.ok(!existsSync(lfsObjectPath(root, OID)))
    // The login goes to the server it's for, not on to where that sends us.
    const login = `Basic ${Buffer.from('ann:pw').toString('base64')}`
    assert.ok(asked.includes(`GET /good ${login}`) && asked.includes(`GET /moved ${login}`) && asked.includes('GET /stored -'))
    // What's here isn't asked for again.
    asked.length = 0
    assert.equal(await fetchLfs(root, url, [good, moved], remote), 0)
    assert.deepEqual(asked, [])
    await assert.rejects(fetchLfs(root, url, [wrong, long], remote), /2 Git LFS files/)
    assert.deepEqual(readdirSync(root, { recursive: true, withFileTypes: true }).filter(f => f.isFile()).map(f => f.name).sort(), [good.oid, moved.oid].sort())
    // Nor does anyone but an admin reach this machine.
    await assert.rejects(fetchLfs(root, url, [gone]), /isn't on the internet/)
  }
  finally {
    main.close()
    store.close()
    rmSync(root, { recursive: true, force: true })
  }
})

it('to another server: what it doesn\'t have, whole and with its length, and what it refuses is said', async () => {
  const root = mkdtempSync(join(tmpdir(), 'kova-lfs-'))
  const dir = join(root, 'a.git')
  const asked: { is: string, length?: string, auth?: string, body: string }[] = []
  let base = ''
  const taken = new Set<string>()
  const refused = new Set<string>()
  const server = createServer(async (req, res) => {
    const chunks: Buffer[] = []
    for await (const chunk of req)
      chunks.push(chunk)
    const body = Buffer.concat(chunks).toString()
    asked.push({ is: `${req.method} ${req.url}`, length: req.headers['content-length'], auth: req.headers.authorization, body })
    if (req.url === '/a/b.git/info/lfs/objects/batch') {
      return res.end(JSON.stringify({ objects: (JSON.parse(body).objects as { oid: string }[]).map(({ oid }) => refused.has(oid)
        ? { oid, error: { code: 413, message: 'Too big for us' } }
        : taken.has(oid) ? { oid } : { oid, actions: { upload: { href: `${base}/put/${oid}`, header: { Authorization: 'LFS x' } }, verify: { href: `${base}/verify` } } }) }))
    }
    if (req.method === 'PUT')
      taken.add(req.url!.slice(5))
    res.end()
  })
  try {
    await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve))
    base = `http://127.0.0.1:${(server.address() as { port: number }).port}`
    const remote = { internal: true, auth: { username: 'ann', password: 'pw' } }
    await gitInit(dir)
    const me = { name: 'Ann', email: 'ann@example.com' }
    const [one, two] = [String(await lfsClean(dir, 'one')), String(await lfsClean(dir, 'number two'))]
    const [a, b] = [parseLfsPointer(one)!, parseLfsPointer(two)!]
    // One whose file isn't here has nothing to send.
    const gone = `version https://git-lfs.github.com/spec/v1\noid sha256:${OID}\nsize 5\n`
    const first = await commitFiles(dir, null, [{ path: 'one', content: one }, { path: 'gone', content: gone }], 'One', me)
    await updateRef(dir, 'refs/heads/main', first, '')
    await sendCopyLfs(dir, `${base}/a/b.git`, remote)
    assert.deepEqual(asked.map(r => r.is), ['POST /a/b.git/info/lfs/objects/batch', `PUT /put/${a.oid}`, 'POST /verify'])
    assert.deepEqual([asked[1]!.body, asked[1]!.length, asked[1]!.auth], ['one', '3', 'LFS x'])
    assert.deepEqual(JSON.parse(asked[2]!.body), a)
    assert.equal(asked[2]!.auth, `Basic ${Buffer.from('ann:pw').toString('base64')}`)

    // Then only what's new to the commits it has, one of which may be unknown here.
    await updateRef(dir, 'refs/heads/main', await commitFiles(dir, first, [{ path: 'two', content: two }], 'Two', me), first)
    asked.length = 0
    await sendCopyLfs(dir, `${base}/a/b.git`, remote, [first, 'f'.repeat(40)])
    assert.deepEqual(JSON.parse(asked[0]!.body).objects, [b])
    asked.length = 0
    await sendCopyLfs(dir, `${base}/a/b.git`, remote)
    assert.deepEqual(asked.map(r => r.is), ['POST /a/b.git/info/lfs/objects/batch'])

    refused.add(a.oid)
    await assert.rejects(sendLfs(dir, `${base}/a/b`, [a, b], remote), /1 Git LFS file wasn't sent: Too big for us/)
  }
  finally {
    server.close()
    rmSync(root, { recursive: true, force: true })
  }
})
