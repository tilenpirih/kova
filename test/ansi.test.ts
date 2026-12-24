import assert from 'node:assert/strict'
import { test } from 'node:test'
import { ansiParts } from '../shared/utils/ansi.ts'

const plain = (line: string) => ansiParts(line).map(p => p.text).join('')

test('colours by name, bold, and back', () => {
  assert.deepEqual(ansiParts('plain'), [{ text: 'plain' }])
  assert.deepEqual(ansiParts('\x1B[31mred\x1B[0m not'), [{ text: 'red', color: 'red' }, { text: ' not' }])
  assert.deepEqual(ansiParts('\x1B[1;92mok\x1B[m'), [{ text: 'ok', bold: true, color: 'bright-green' }])
  assert.equal(ansiParts('\x1B[31ma\x1B[39mb')[1]!.color, undefined)
})

test('256 and true colours; a background changes nothing', () => {
  assert.equal(ansiParts('\x1B[38;5;9mx')[0]!.color, 'bright-red')
  assert.equal(ansiParts('\x1B[38;5;196mx')[0]!.color, 'rgb(255 0 0)')
  assert.equal(ansiParts('\x1B[38;2;1;2;3mx')[0]!.color, 'rgb(1 2 3)')
  assert.deepEqual(ansiParts('\x1B[48;5;196;32mx'), [{ text: 'x', color: 'green' }])
})

test('other escape codes are dropped', () => {
  assert.equal(plain('\x1B[2K\x1B[1Gdone\x1B]8;;https://x\x07link\x1B]8;;\x07'), 'donelink')
  assert.equal(plain(''), '')
})
