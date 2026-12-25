import assert from 'node:assert/strict'
import { it } from 'node:test'
import { renderMarkdown } from '../server/utils/markdown.ts'
import { countTasks, tickable, toggleTask } from '../shared/utils/tasks.ts'

const render = (source: string) => renderMarkdown(source, { repo: 'a/b', ref: 'main', dir: '', rootIsRepo: false })
const lines = (html: string) => [...html.matchAll(/data-line="(\d+)"/g)].map(m => Number(m[1]))

it('task lists: each checkbox knows its line, code and the author\'s own HTML don\'t count', () => {
  const source = 'Steps:\n\n- [ ] open\n- [x] crash\n  - [ ] nested\n\n```\n- [ ] in code\n```\n\n> - [X] quoted\n\n<ul><li>[ ] html</li></ul>\n\n1. [ ] numbered'
  const html = render(source)
  assert.deepEqual(lines(html), [2, 3, 4, 10, 14])
  assert.equal((html.match(/type="checkbox"/g) ?? []).length, 6)
  assert.match(html, /data-line="3" disabled checked>/)
  assert.doesNotMatch(tickable(html), /data-line="\d+" disabled/)
  assert.match(tickable(html), /<input type="checkbox" disabled>/)

  // Loose lists (a blank line between items) wrap each in <p>.
  assert.deepEqual(lines(render('- [ ] a\n\n- [ ] b\r\n- [x] c')), [0, 2, 3])
})

it('toggleTask: ticks the line given, leaves the rest; nothing when that line has no task', () => {
  const source = '- [ ] open\r\n- [x] crash [ ] not this\n- [ ] last'
  assert.equal(toggleTask(source, 0, true), '- [x] open\r\n- [x] crash [ ] not this\n- [ ] last')
  assert.equal(toggleTask(source, 1, false), '- [ ] open\r\n- [ ] crash [ ] not this\n- [ ] last')
  assert.equal(toggleTask('> - [X] quoted', 0, false), '> - [ ] quoted')
  assert.equal(toggleTask(source, 7, true), undefined)
  assert.equal(toggleTask('plain', 0, true), undefined)
})

it('countTasks: as many as are shown, and how many are ticked', () => {
  assert.deepEqual(countTasks('Steps:\n\n- [ ] open\n- [x] crash\n  * [X] nested\n\n```\n- [ ] in code\n```\n\n> - [ ] quoted\r\n\n1. [ ] numbered'), { done: 2, total: 5 })
  assert.equal(countTasks('[ ] no list, -[ ] none, `- [ ] code`\n- [ ]\n- [y] no'), null)
})

it('README pictures: <source srcset> candidates point into the repo like <img src>', () => {
  const html = renderMarkdown('<picture><source media="(prefers-color-scheme: dark)" srcset="docs/a.webp, docs/a@2x.webp 2x"><img src="docs/b.png"></picture>', { repo: 'o/r', ref: 'main', dir: '' })
  assert.match(html, /srcset="\/o\/r\/raw\/main\/docs\/a\.webp, \/o\/r\/raw\/main\/docs\/a@2x\.webp 2x"/)
  assert.match(html, /src="\/o\/r\/raw\/main\/docs\/b\.png"/)
  // A page's wait until they're near; a comment's don't.
  assert.doesNotMatch(html, /loading/)
  assert.match(renderMarkdown('![a](b.png)', { repo: 'o/r', ref: 'main', dir: '', anchors: true }), /<img[^>]* loading="lazy"/)
})
