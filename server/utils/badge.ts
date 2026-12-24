// A README's badge ("CI | passing"), drawn as shields.io's flat ones are. Plain node: test/badge.test.ts.

const COLORS = { good: '#1a7f37', bad: '#cf222e', none: '#6e7781' }

/** About as wide as Verdana 11 draws it; `textLength` makes it exactly that, whatever font there is. */
const width = (text: string) => Math.round([...text].reduce((sum, c) => sum + (/[\s.,:;|!'()[\]fijlrt]/.test(c) ? 4.2 : /[mw@%]/i.test(c) ? 10.2 : /[A-Z]/.test(c) ? 7.8 : 6.8), 0))
const escaped = (text: string) => text.replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`)

export function badge(label: string, value: string, color: keyof typeof COLORS) {
  // A name as long as someone likes isn't a badge any more; and no control characters, which aren't XML.
  const name = [...label.replace(/\p{Cc}/gu, ' ')].slice(0, 60).join('')
  const [a, b] = [width(name) + 12, width(value) + 12]
  const text = (words: string, x: number, length: number) => `<text x="${x}" y="14" textLength="${length}">${escaped(words)}</text>`
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${a + b}" height="20" role="img" aria-label="${escaped(`${name}: ${value}`)}">`
    + `<title>${escaped(`${name}: ${value}`)}</title><clipPath id="r"><rect width="${a + b}" height="20" rx="3"/></clipPath>`
    + `<g clip-path="url(#r)"><rect width="${a}" height="20" fill="#24292f"/><rect x="${a}" width="${b}" height="20" fill="${COLORS[color]}"/></g>`
    + `<g fill="#fff" font-family="Verdana,Geneva,DejaVu Sans,sans-serif" font-size="11">${text(name, 6, a - 12)}${text(value, a + 6, b - 12)}</g></svg>`
}
