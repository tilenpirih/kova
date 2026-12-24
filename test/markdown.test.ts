import assert from 'node:assert/strict'
import { it } from 'node:test'
import { headingSlug, renderMarkdown } from '../server/utils/markdown.ts'
import { issuesIn, mentionsIn } from '../shared/utils/mentions.ts'

const people = new Map([['bob', 'bob'], ['ann.lee', 'Ann.Lee']])
const comment = (text: string) => renderMarkdown(text, { repo: 'acme/site', ref: 'main', dir: '', rootIsRepo: false, references: { repo: 'acme/site', people } }).trim()
const readme = (text: string) => renderMarkdown(text, { repo: 'acme/site', ref: 'main', dir: 'docs', anchors: true }).trim()

it('mentions: names, not addresses, packages, links or the full stop after them', () => {
  assert.deepEqual(mentionsIn('@bob, (@ann.lee) and @bob. Then @carol...'), ['bob', 'ann.lee', 'carol'])
  assert.deepEqual(mentionsIn('me@acme.com @types/node [@dave](https://x/dave) a/@b @x@y'), [])
})

it('issues a text names: here, elsewhere, by their address; each once', () => {
  assert.deepEqual(issuesIn('Fixes #12, see #12 and acme/platform/api#3. Not a#4, x/#5 or &#39;'), [{ repo: undefined, number: 12 }, { repo: 'acme/platform/api', number: 3 }])
  assert.deepEqual(issuesIn('https://git.acme.com/acme/site/pull/7#comment-1 https://other.com/a/b/issues/8', 'https://git.acme.com'), [{ repo: 'acme/site', number: 7 }])
})

it('references: people who are here, issues, commits; not in code, links or URLs', () => {
  assert.equal(comment('Thanks @bob. See #12'), '<p>Thanks <a href="/bob">@bob</a>. See <a href="/acme/site/issues/12">#12</a></p>')
  assert.equal(comment('@ANN.LEE and @nobody'), '<p><a href="/Ann.Lee">@ANN.LEE</a> and @nobody</p>')
  assert.equal(comment('[see #12 by @bob](https://x.com/a)'), '<p><a href="https://x.com/a">see #12 by @bob</a></p>')
  assert.equal(comment('`@bob #1`'), '<p><code>@bob #1</code></p>')
  assert.equal(comment('https://x.com/a/#12'), '<p><a href="https://x.com/a/#12">https://x.com/a/#12</a></p>')
  assert.equal(comment('acme/platform/api#3'), '<p><a href="/acme/platform/api/issues/3">acme/platform/api#3</a></p>')
  const sha = 'a'.repeat(40)
  assert.equal(comment(`in ${sha}`), `<p>in <a href="/acme/site/commit/${sha}"><code>aaaaaaa</code></a></p>`)
  assert.equal(comment('**#4**'), '<p><strong><a href="/acme/site/issues/4">#4</a></strong></p>')
})

it('a file\'s own text has no references, but anchors its links find', () => {
  assert.equal(readme('#12 @bob'), '<p>#12 @bob</p>')
  assert.equal(headingSlug('What\'s new in `v2`?'), 'whats-new-in-v2')
  assert.match(readme('## Install it\n\n## Install it'), /<h2 id="user-content-install-it">.*<h2 id="user-content-install-it-1">/s)
  assert.match(readme('[go](#Install-it)'), /href="#user-content-install-it"/)
  assert.match(readme('<a name="top"></a>'), /<a id="user-content-top">/)
  assert.match(readme('[b](b.md#x)'), /href="\/acme\/site\/blob\/main\/docs\/b\.md#x"/)
  assert.doesNotMatch(comment('## Title'), /id=/)
})

it('alerts, as GitHub writes them', () => {
  assert.equal(readme('> [!NOTE]\n> Mind **this**').replace(/\n/g, ''), '<blockquote class="alert alert-note"><p class="alert-title">Note</p><p>Mind <strong>this</strong></p></blockquote>')
  assert.equal(readme('> [!warning]\n>\n> Two').replace(/\n/g, ''), '<blockquote class="alert alert-warning"><p class="alert-title">Warning</p><p>Two</p></blockquote>')
  assert.equal(readme('> [!NOTE] same line').replace(/\n/g, ''), '<blockquote><p>[!NOTE] same line</p></blockquote>')
})

it('tasks keep their line, scripts and handlers go', () => {
  assert.match(comment('- [x] done\n- [ ] not'), /<li class="task"><input type="checkbox" data-line="0" disabled checked> done/)
  assert.equal(comment('<b onclick="x()">hi</b><script>x()</script>'), '<p><b>hi</b></p>')
  assert.doesNotMatch(comment('<p class="alert-title evil">x</p>'), /evil/)
})
