import assert from 'node:assert/strict'
import { it } from 'node:test'
import { mentionsIn, teamsIn } from '../shared/utils/mentions.ts'
import { linkMentions, outsideCode } from '../shared/utils/outsideCode.ts'

it('outsideCode: prose changed, fences and inline code kept', () => {
  const up = (text: string) => outsideCode(text, t => t.toUpperCase())
  assert.equal(up('hi @bob'), 'HI @BOB')
  assert.equal(up('use `@click` here'), 'USE `@click` HERE')
  assert.equal(up('a\n```suggestion\n<b @click="x">\n```\nb'), 'A\n```suggestion\n<b @click="x">\n```\nB')
  assert.equal(up('~~~\n@x\n~~~\n@y'), '~~~\n@x\n~~~\n@Y')
  assert.equal(up('```\nnot closed @x'), '```\nNOT CLOSED @X')
})

it('linkMentions: names to their profiles there, not emails, code or a sentence\'s full stop', () => {
  const link = (text: string) => linkMentions(text, 'https://github.com')
  assert.equal(link('to your liking @junegunn . Ask @vheon.'), 'to your liking [@junegunn](https://github.com/junegunn) . Ask [@vheon](https://github.com/vheon).')
  assert.equal(link('@a-b first, me@example.com, (@c), `@click`'), '[@a-b](https://github.com/a-b) first, me@example.com, ([@c](https://github.com/c)), `@click`')
  assert.equal(link('```\n@decorator\n```'), '```\n@decorator\n```')
})

it('mentions: people and teams, each only as what they are', () => {
  const text = 'Ask @ann, @acme/back-end and @acme/platform/api. Not me@acme/x.com, @types/, a/@b/c or [@old/team](x).'
  assert.deepEqual(mentionsIn(text), ['ann'])
  assert.deepEqual(teamsIn(text), ['acme/back-end', 'acme/platform/api'])
})
