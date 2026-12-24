import assert from 'node:assert/strict'
import { it } from 'node:test'
import { nextItem } from '../shared/utils/listItem.ts'

it('Enter goes on with a list, and ends it on an empty item', () => {
  assert.equal(nextItem('- milk'), '- ')
  assert.equal(nextItem('  * milk'), '  * ')
  assert.equal(nextItem('9. ninth'), '10. ')
  assert.equal(nextItem('1) first'), '2) ')
  assert.equal(nextItem('- [x] done'), '- [ ] ')
  assert.equal(nextItem('> said'), '> ')
  assert.equal(nextItem('- '), '')
  assert.equal(nextItem('- [ ] '), '')
  assert.equal(nextItem('plain text'), undefined)
  assert.equal(nextItem('-5 degrees'), undefined)
  assert.equal(nextItem('2026.5 is a number'), undefined)
})
