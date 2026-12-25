import { Buffer } from 'node:buffer'
import sanitizeHtml from 'sanitize-html'
import { ansiParts } from '../../shared/utils/ansi.ts'
import { renderMarkdown } from './markdown.ts'

// Jupyter notebooks (.ipynb) as pages: their text, code and what it printed or drew, as GitHub shows them. Nothing of
// one runs: a cell's widgets and scripts are left out, its HTML (a table of pandas') is sanitized. Plain node:
// test/notebook.test.ts.

type Text = string | string[]
interface Output { output_type?: string, text?: Text, data?: Record<string, Text>, ename?: string, evalue?: string, traceback?: string[] }
interface Cell { cell_type?: string, source?: Text, outputs?: Output[], attachments?: Record<string, Record<string, Text>> }

const joined = (text: unknown) => Array.isArray(text) ? text.join('') : typeof text === 'string' ? text : ''
const escape = (text: string) => text.replace(/[&<>"]/g, c => `&#${c.charCodeAt(0)};`)
/** Past this a cell's text is cut: a training run's progress bar can be megabytes. */
const LONGEST = 20_000
const BASE64 = /^[\w+/=\s]+$/

function printed(text: string, error = false) {
  // A progress bar writes over its own line: only the last of it was left to see.
  const lines = text.slice(0, LONGEST).split('\n').map(line => line.replace(/\r+$/, '')).map(line => ansiParts(line.slice(line.lastIndexOf('\r') + 1)).map(p => p.text).join(''))
  const shown = lines.join('\n').trimEnd()
  return shown && `<pre class="output${error ? ' output-error' : ''}">${escape(shown)}${text.length > LONGEST ? '\n…' : ''}</pre>`
}

/** An <img> of base64 or an SVG: neither can run or load anything there. */
function picture(type: string, data: string) {
  const base64 = type === 'image/svg+xml' ? Buffer.from(data).toString('base64') : data.replace(/\s/g, '')
  return BASE64.test(base64) ? `<p><img src="data:${type};base64,${base64}" alt=""></p>` : ''
}

/** The richest of what a cell gave that shows here, as Jupyter picks. */
function shown(data: Record<string, Text>, markdown: (text: string) => string) {
  for (const type of ['image/svg+xml', 'image/png', 'image/jpeg', 'image/gif', 'image/webp']) {
    if (data[type])
      return picture(type, joined(data[type]))
  }
  if (data['text/html']) {
    const html = sanitizeHtml(joined(data['text/html']).slice(0, LONGEST * 10), { allowedAttributes: { 'a': ['href', 'title'], '*': ['align', 'colspan', 'rowspan'] } })
    // A chart that a script would have drawn leaves nothing: its text then.
    if (html.replace(/<[^>]*>/g, '').trim())
      return `<div class="output">${html}</div>`
  }
  if (data['text/markdown'])
    return markdown(joined(data['text/markdown']))
  if (data['text/latex'])
    return markdown(joined(data['text/latex']))
  return printed(joined(data['text/plain']))
}

/** A notebook as HTML, its relative links as renderMarkdown resolves them; undefined for a file that isn't one. */
export function renderNotebook(source: string, place: Pick<Parameters<typeof renderMarkdown>[1], 'repo' | 'ref' | 'dir'>) {
  let book: { cells?: Cell[], metadata?: { language_info?: { name?: string }, kernelspec?: { language?: string } } }
  try {
    book = JSON.parse(source)
  }
  catch {
    return
  }
  // ponytail: nbformat 4 (since 2015); 3 kept its cells in worksheets.
  if (!Array.isArray(book?.cells))
    return
  const language = String(book.metadata?.language_info?.name ?? book.metadata?.kernelspec?.language ?? 'python')
  const code = /^[\w+#.-]{1,30}$/.test(language) ? ` class="language-${language.toLowerCase()}"` : ''
  const markdown = (text: string) => renderMarkdown(text, { ...place, anchors: true })
  return book.cells.map(cell => {
    const text = joined(cell?.source)
    if (cell?.cell_type === 'markdown') {
      // Pictures pasted into the cell: ![](attachment:name), put in once the rest is sanitized.
      const files = Object.entries(cell.attachments ?? {})
      const named = files.reduce((s, [name], i) => s.replaceAll(`attachment:${name}`, `https://attachment.invalid/${i}`), text)
      return markdown(named).replace(/https:\/\/attachment\.invalid\/(\d+)/g, (_, i) => {
        const [type, data] = Object.entries(files[Number(i)]?.[1] ?? {}).find(([type]) => /^image\/(?:png|jpeg|gif|webp)$/.test(type)) ?? []
        const base64 = joined(data).replace(/\s/g, '')
        return type && BASE64.test(base64) ? `data:${type};base64,${base64}` : ''
      })
    }
    if (cell?.cell_type !== 'code')
      return text && `<pre>${escape(text)}</pre>`
    const outputs = (Array.isArray(cell.outputs) ? cell.outputs : []).map(o => {
      if (o?.output_type === 'stream')
        return printed(joined(o.text))
      if (o?.output_type === 'error')
        return printed(o.traceback?.length ? o.traceback.join('\n') : `${o.ename}: ${o.evalue}`, true)
      return o?.data ? shown(o.data, markdown) : ''
    })
    return [text.trim() && `<pre><code${code}>${escape(text)}</code></pre>`, ...outputs].filter(Boolean).join('\n')
  }).filter(Boolean).join('\n')
}
