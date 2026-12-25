import assert from 'node:assert/strict'
import { it } from 'node:test'
import { headingSlug, renderMarkdown } from '../server/utils/markdown.ts'
import { issuesIn, mentionsIn } from '../shared/utils/mentions.ts'

const people = new Map([['bob', 'bob'], ['ann.lee', 'Ann.Lee'], ['acme', 'Acme'], ['acme/platform', 'acme/platform']])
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
  assert.equal(comment('@acme/back-end, @acme/platform/api. Not @types/node'), '<p><a href="/Acme?tab=teams">@acme/back-end</a>, <a href="/acme/platform?tab=teams">@acme/platform/api</a>. Not @types/node</p>')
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

it('emoji by their names, not in code, addresses or times', () => {
  assert.equal(comment('Shipped :tada: :+1:'), '<p>Shipped 🎉 👍</p>')
  assert.equal(comment('`:tada:` :nosuchthing: 10:30:45 :) 8)'), '<p><code>:tada:</code> :nosuchthing: 10:30:45 :) 8)</p>')
  assert.equal(comment('see http://x.com/:tada:/a'), '<p>see <a href="http://x.com/:tada:/a">http://x.com/:tada:/a</a></p>')
})

it('footnotes: at the end, there and back, each comment\'s its own', () => {
  const file = readme('Fast[^why].\n\n[^why]: Because.')
  assert.match(file, /<sup><a href="#user-content-fn1" id="user-content-fnref1">\[1\]<\/a><\/sup>/)
  assert.match(file, /<section class="footnotes">.*<li id="user-content-fn1">.*Because\..*href="#user-content-fnref1"/s)
  const ids = (html: string) => [...html.matchAll(/ id="([^"]+)"/g)].map(m => m[1]!)
  const [one, two] = [comment('A[^1]\n\n[^1]: One'), comment('B[^1]\n\n[^1]: Two')]
  assert.equal(new Set([...ids(one), ...ids(two)]).size, 4)
  // Each link leads to an id in the same text.
  for (const html of [one, file]) {
    for (const [, to] of html.matchAll(/href="#([^"]+)"/g))
      assert.ok(ids(html).includes(to!), to)
  }
  assert.equal(comment('not one: [^x]'), '<p>not one: [^x]</p>')
})

it('a Mermaid diagram stays code here, for the browser to draw', () => {
  assert.equal(comment('```mermaid\ngraph TD; A-->B\n```'), '<pre><code class="language-mermaid">graph TD; A--&gt;B\n</code></pre>')
})

it('a video or a sound where a picture is written plays, with controls and never by itself', () => {
  assert.equal(comment('![The bug](/acme/site/uploads/abc.mp4)'), '<p><video src="/acme/site/uploads/abc.mp4" controls preload="metadata" playsinline aria-label="The bug"></video></p>')
  assert.equal(readme('![](demo.webm?raw=1)'), '<p><video src="/acme/site/raw/main/docs/demo.webm" controls preload="metadata" playsinline></video></p>')
  assert.match(readme('![Ring](a/ring.mp3)'), /^<p><audio src="\/acme\/site\/raw\/main\/docs\/a\/ring\.mp3" controls/)
  assert.equal(readme('<video src="a.mp4" autoplay loop onplay="x()" poster="javascript:x()"></video>'), '<p><video src="/acme/site/raw/main/docs/a.mp4" controls preload="metadata"></video></p>')
  assert.match(readme('<video width="320"><source src="a.mp4" type="video/mp4"></video>'), /<video width="320" controls preload="metadata"><source type="video\/mp4" src="\/acme\/site\/raw\/main\/docs\/a\.mp4">/)
  assert.match(readme('![Shot](a.png)'), /<img src="\/acme\/site\/raw\/main\/docs\/a\.png" alt="Shot" loading="lazy"/)
})

it('math is kept from the rest of the text; prices, variables and code are not math', () => {
  const math = (tex: string) => `<code class="language-math">${tex}</code>`
  assert.equal(comment('So $a_1 * b_2 * c$ and $`x`$.'), `<p>So ${math('a_1 * b_2 * c')} and ${math('x')}.</p>`)
  assert.equal(comment('$a < b$'), `<p>${math('a &lt; b')}</p>`)
  assert.equal(comment('$$x$$ in a line'), '<p><code class="language-math math-display">x</code> in a line</p>')
  for (const block of ['$$\\frac{1}{2}$$', '$$\n\\frac{1}{2}\n$$', '```math\n\\frac{1}{2}\n```'])
    assert.match(comment(block), /^<pre><code class="language-math">\\frac\{1\}\{2\}\n?<\/code><\/pre>$/)
  assert.equal(comment('> $$\n> a\n> $$'), '<blockquote>\n<pre><code class="language-math">a</code></pre>\n</blockquote>')
  for (const text of ['It costs $5, or $10', 'from $5 to $10', '$HOME/$USER', 'US$5 and a$b$c', '$ x $', '\\$x$', '$$', '$$\nnever closed'])
    assert.doesNotMatch(comment(text), /math/, text)
  assert.equal(comment('`$x$`'), '<p><code>$x$</code></p>')
})
