import assert from 'node:assert/strict'
import { Buffer } from 'node:buffer'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { it } from 'node:test'
import { commitFiles, gitInit, updateRef } from '../server/utils/git.ts'
import { lfsClean, lfsObjectPath, lfsObjectsNew, lfsPaths, lfsToken, lfsTokenUserId, linkLfsObject, parseLfsPointer } from '../server/utils/lfs.ts'
import './t.ts'

const OID = `${'a'.repeat(62)}bc`

it('pointer files: the object they stand for; anything else is no pointer', () => {
  assert.deepEqual(parseLfsPointer(`version https://git-lfs.github.com/spec/v1\noid sha256:${OID}\nsize 12345\n`), { oid: OID, size: 12345 })
  for (const other of ['hello\n', `version https://git-lfs.github.com/spec/v1\noid sha256:${OID.slice(1)}\nsize 1\n`, `x${'y'.repeat(300)}`])
    assert.equal(parseLfsPointer(other), undefined)
  assert.equal(lfsObjectPath('/r.git', OID), `/r.git/lfs/objects/aa/aa/${OID}`)
})

it('tokens: for one repo, until they expire', () => {
  const token = lfsToken(7, 3, 0)
  assert.equal(lfsTokenUserId(`LFS ${token}`, 3, 1000), 7)
  assert.equal(lfsTokenUserId(`LFS ${token}`, 4, 1000), undefined)
  assert.equal(lfsTokenUserId(`Bearer ${token}`, 3, 1000), undefined)
  assert.equal(lfsTokenUserId(`LFS ${token}`, 3, 3600_000), undefined)
  assert.equal(lfsTokenUserId(undefined, 3), undefined)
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
    assert.deepEqual(await lfsObjectsNew(dir, second), [oid])
    await linkLfsObject(dir, other, oid)
    await linkLfsObject(dir, other, oid)
    assert.deepEqual([...readFileSync(lfsObjectPath(other, oid))], [0, 1, 2])
    await updateRef(dir, 'refs/heads/main', second, first)
    assert.deepEqual(await lfsObjectsNew(dir, second), [])
  }
  finally {
    rmSync(root, { recursive: true, force: true })
  }
})
