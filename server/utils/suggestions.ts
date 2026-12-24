import { Buffer, isAscii, isUtf8 } from 'node:buffer'

// Suggested changes put into a file. No Nitro auto-imports in this file: test/suggestion.test.ts runs it with plain node.

/** New text for a file's lines `first` to `last` (from 1); no lines: they go. */
export interface LineEdit { first: number, last: number, lines: string[] }

/**
 * The file with its lines changed, every other byte as it was: it may be in an older encoding than UTF-8. Or why not:
 * `gone` (a line past its end), `overlap` (two on one line), `encoding` (letters its encoding, unknown here, would
 * write otherwise).
 */
export function editLines(file: Buffer, edits: LineEdit[]): Buffer | 'gone' | 'overlap' | 'encoding' {
  // One character per byte, and back.
  const text = file.toString('latin1').split('\n')
  const sorted = edits.toSorted((a, b) => a.first - b.first)
  if (sorted.some(e => e.last > text.length))
    return 'gone'
  if (sorted.some((e, i) => i > 0 && e.first <= sorted[i - 1]!.last))
    return 'overlap'
  if (!isUtf8(file) && edits.some(e => !isAscii(Buffer.from(e.lines.join('')))))
    return 'encoding'
  for (const { first, last, lines } of sorted.reverse()) {
    // In the file's own line ends: a Windows file keeps its \r.
    const end = text[last - 1]!.endsWith('\r') ? '\r' : ''
    text.splice(first - 1, last - first + 1, ...lines.map(l => Buffer.from(l + end).toString('latin1')))
  }
  return Buffer.from(text.join('\n'), 'latin1')
}
