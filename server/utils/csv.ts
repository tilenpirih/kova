// CSV and TSV files as tables. Plain node: test/csv.test.ts.

/** The separator a file's first line has most of, outside quotes: a comma, or what Excel writes in much of Europe. */
function separatorOf(text: string) {
  const first = text.slice(0, 10_000).replace(/"[^"]*"/g, '').split(/\r?\n/, 1)[0]!
  return [',', ';', '\t', '|'].map(c => ({ c, n: first.split(c).length })).sort((a, b) => b.n - a.n)[0]!.c
}

/** The first `max` rows: cells apart by `separator`, those in quotes may hold it, line breaks and "" for a quote. */
export function parseCsv(text: string, separator = separatorOf(text), max = Infinity) {
  const rows: string[][] = []
  let row: string[] = []
  let at = text.startsWith('\uFEFF') ? 1 : 0
  while (at < text.length && rows.length < max) {
    let cell = ''
    if (text[at] === '"') {
      for (at++; at < text.length; at++) {
        const quote = text.indexOf('"', at)
        cell += text.slice(at, quote < 0 ? undefined : quote)
        at = quote < 0 ? text.length : quote + 1
        // Two are one inside; one ends it.
        if (text[at] !== '"')
          break
        cell += '"'
      }
    }
    // Up to the separator or the line's end (nothing, after a closing quote).
    const start = at
    while (at < text.length && text[at] !== separator && text[at] !== '\n' && text[at] !== '\r')
      at++
    row.push(cell + text.slice(start, at))
    if (text[at] === separator) {
      at++
      // A separator that ends the file has an empty cell after it.
      if (at < text.length)
        continue
      row.push('')
    }
    if (text[at] === '\r')
      at++
    if (text[at] === '\n')
      at++
    if (row.length > 1 || row[0])
      rows.push(row)
    row = []
  }
  return rows
}

/**
 * A table of a file's first `max` rows (fewer of wide ones: 50,000 cells), its first one the header; undefined for what
 * makes no table: one column, or hundreds.
 */
export function csvTable(text: string, escape: (text: string) => string, max = 1000) {
  const columns = parseCsv(text, undefined, 1)[0]?.length ?? 0
  max = Math.min(max, Math.floor(50_000 / (columns || 1)))
  const rows = parseCsv(text, undefined, max + 2)
  const more = rows.length > max + 1
  const [head = [], ...body] = rows.slice(0, max + 1)
  if (head.length < 2 || rows.some(r => r.length > 200))
    return undefined
  const cell = (value: string) => value.length < 40 && /^[-+]?[\d.,\s]*\d\s*%?$/.test(value) ? `<td align="right">${escape(value)}</td>` : `<td>${escape(value)}</td>`
  return {
    /** How many rows it has, when the file has more. */
    cut: more ? max : undefined,
    html: `<table><thead><tr>${head.map(h => `<th>${escape(h)}</th>`).join('')}</tr></thead><tbody>${body.map(r => `<tr>${r.map(cell).join('')}</tr>`).join('')}</tbody></table>`,
  }
}
