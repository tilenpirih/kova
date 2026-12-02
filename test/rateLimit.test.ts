import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, it } from 'node:test'

const work = mkdtempSync(join(tmpdir(), 'rate-test-'))
after(() => rmSync(work, { recursive: true, force: true }))
// db.ts finds the database through Nitro's runtime config.
Object.assign(globalThis, { useRuntimeConfig: () => ({ dataDir: work }) })
const { rateLimitHit } = await import('../server/utils/rateLimit.ts')

it('counts calls per key in a window, then lets them through again', () => {
  assert.equal(rateLimitHit('login:a', 2, 1000, 0), 0)
  assert.equal(rateLimitHit('login:a', 2, 1000, 10), 0)
  assert.equal(rateLimitHit('login:a', 2, 1000, 500), 1)
  assert.equal(rateLimitHit('login:b', 2, 1000, 500), 0)
  // The window is over: counting starts again, from this call.
  assert.equal(rateLimitHit('login:a', 2, 1000, 1000), 0)
  assert.equal(rateLimitHit('login:a', 2, 1000, 1500), 0)
  assert.equal(rateLimitHit('login:a', 2, 1000, 1600), 1)
})
