import assert from 'node:assert/strict'
import { it } from 'node:test'
import { renderNotebook } from '../server/utils/notebook.ts'

const place = { repo: 'acme/lab', ref: 'main', dir: 'notes' }
const book = (...cells: object[]) => renderNotebook(JSON.stringify({ nbformat: 4, metadata: { language_info: { name: 'python' } }, cells }), place)
const code = (source: string, ...outputs: object[]) => ({ cell_type: 'code', source, outputs })

it('a notebook: its text, code and what came out of it', () => {
  assert.equal(
    book({ cell_type: 'markdown', source: ['# Load\n', 'See [it](a.csv)'] }, code('df = a < b', { output_type: 'stream', text: ['1%\r50%\r100%\n', '\x1B[31mdone\x1B[0m\n'] })),
    '<h1 id="user-content-load"><a class="anchor" href="#user-content-load" aria-hidden="true" tabindex="-1"></a>Load</h1>\n<p>See <a href="/acme/lab/blob/main/notes/a.csv">it</a></p>\n\n<pre><code class="language-python">df = a &#60; b</code></pre>\n<pre class="output">100%\ndone</pre>',
  )
  assert.match(book(code('', { output_type: 'execute_result', data: { 'text/plain': '<Figure>', 'image/png': 'aGk=\n' } }))!, /^<p><img src="data:image\/png;base64,aGk=" alt=""><\/p>$/)
  assert.match(book(code('x', { output_type: 'error', ename: 'E', evalue: 'no', traceback: ['\x1B[0;31mE\x1B[0m: no'] }))!, /<pre class="output output-error">E: no<\/pre>/)
})

it('nothing of a notebook runs or gets out of its place', () => {
  const html = book(
    code('</code><script>x()</script>', { output_type: 'display_data', data: { 'text/html': '<style>x</style><script>x()</script><table onclick="x()"><tr><td colspan="2">1</td></tr></table>' } }),
    code('', { output_type: 'display_data', data: { 'image/png': '"><script>x()</script>' } }),
    code('', { output_type: 'display_data', data: { 'image/svg+xml': '<svg onload="x()"></svg>' } }),
    code('', { output_type: 'display_data', data: { 'text/html': '<script>plot()</script>', 'text/plain': 'Figure(1)' } }),
    { cell_type: 'markdown', source: '![a](attachment:a.png) ![b](attachment:b.svg)', attachments: { 'a.png': { 'image/png': 'aGk=' }, 'b.svg': { 'image/svg+xml': '<svg/>' } } },
    { cell_type: 'raw', source: '<b>' },
  )!
  assert.doesNotMatch(html, /<script|<style|onclick|<svg/)
  assert.match(html, /<div class="output"><table><tr><td colspan="2">1<\/td><\/tr><\/table><\/div>/)
  assert.match(html, /<pre class="output">Figure\(1\)<\/pre>/)
  assert.match(html, /<img src="data:image\/png;base64,aGk=" alt="a"/)
  assert.match(html, /<pre>&#60;b&#62;<\/pre>/)
})

it('not a notebook, or a broken one: its text is shown instead', () => {
  for (const text of ['', '{', '[]', 'null', '{"cells": 1}', '{"worksheets": []}'])
    assert.equal(renderNotebook(text, place), undefined)
  assert.equal(book(null as never, { cell_type: 'code', outputs: [null] }), '')
})
