import assert from 'node:assert/strict'
import { it } from 'node:test'
import { outsideCode } from '../shared/utils/outsideCode.ts'

it('outsideCode: prose changed, fences and inline code kept', () => {
  const up = (text: string) => outsideCode(text, t => t.toUpperCase())
  assert.equal(up('hi @bob'), 'HI @BOB')
  assert.equal(up('use `@click` here'), 'USE `@click` HERE')
  assert.equal(up('a\n```suggestion\n<b @click="x">\n```\nb'), 'A\n```suggestion\n<b @click="x">\n```\nB')
  assert.equal(up('~~~\n@x\n~~~\n@y'), '~~~\n@x\n~~~\n@Y')
  assert.equal(up('```\nnot closed @x'), '```\nNOT CLOSED @X')
})
