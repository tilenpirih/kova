import assert from 'node:assert/strict'
import { Buffer } from 'node:buffer'
import { it } from 'node:test'
import { totpCode, totpStep } from '../server/utils/totp.ts'

// RFC 6238 appendix B, SHA-1: the secret "12345678901234567890" in base32, and the last 6 digits of each 8-digit code.
const SECRET = 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ'

it('matches the RFC test vectors', () => {
  assert.equal(Buffer.from('12345678901234567890').toString('hex'), '3132333435363738393031323334353637383930')
  for (const [time, code] of [[59, '287082'], [1111111109, '081804'], [1111111111, '050471'], [1234567890, '005924'], [2000000000, '279037']] as const)
    assert.equal(totpCode(SECRET, Math.floor(time / 30)), code)
})

it('accepts the step either side, nothing further', () => {
  const now = 1234567890 * 1000
  const step = Math.floor(1234567890 / 30)
  assert.equal(totpStep(SECRET, totpCode(SECRET, step + 1), now), step + 1)
  assert.equal(totpStep(SECRET, totpCode(SECRET, step - 1), now), step - 1)
  assert.equal(totpStep(SECRET, totpCode(SECRET, step + 2), now), undefined)
  assert.equal(totpStep(SECRET, '12345', now), undefined)
})
