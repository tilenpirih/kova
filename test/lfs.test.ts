import assert from 'node:assert/strict'
import { it } from 'node:test'
import { lfsObjectPath, lfsToken, lfsTokenUserId, parseLfsPointer } from '../server/utils/lfs.ts'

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
