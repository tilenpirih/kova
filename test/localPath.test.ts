import assert from 'node:assert/strict'
import { it } from 'node:test'
import { localPath } from '../shared/utils/localPath.ts'

it('localPath: paths here, never another site', () => {
  assert.equal(localPath('/acme/site/pull/3?tab=files#c1'), '/acme/site/pull/3?tab=files#c1')
  for (const bad of ['//evil.com', '/\\\\evil.com', '/\\evil.com', 'https://evil.com', 'javascript:alert(1)', '/\t/evil.com', '', undefined, null])
    assert.equal(localPath(bad), '/', String(bad))
})
