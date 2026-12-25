import assert from 'node:assert/strict'
import { it } from 'node:test'
import { unaccented } from '../shared/utils/unaccented.ts'

it('takes accents off without leaving anything in their place', () => {
  assert.equal(unaccented('Čudna žaga, še ena'), 'Cudna zaga, se ena')
  assert.equal(unaccented('Đorđević Łukasz Åse Straße'), 'Dordevic Lukasz Ase Strasse')
  assert.equal(unaccented('plain-name_1.x'), 'plain-name_1.x')
  assert.equal(unaccented('Привет 你好'), 'Привет 你好')
})
