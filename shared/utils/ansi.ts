export interface AnsiPart { text: string, /** 'red', 'bright-red' … or a CSS colour. */ color?: string, bold?: boolean, dim?: boolean, underline?: boolean }

const NAMES = ['black', 'red', 'green', 'yellow', 'blue', 'magenta', 'cyan', 'white']
// eslint-disable-next-line no-control-regex -- the escape character starts the codes
const CODES = /\x1B\[([\d;:]*)([A-Z])|\x1B\][^\x07\x1B]*(?:\x07|\x1B\\)|\x1B[()][A-Z\d]/gi

/** One of the 256 colours: the 16 by name, then a 6×6×6 cube, then greys. */
function color256(n: number) {
  if (n < 16)
    return `${n > 7 ? 'bright-' : ''}${NAMES[n % 8]}`
  if (n > 231) {
    const grey = 8 + (n - 232) * 10
    return `rgb(${grey} ${grey} ${grey})`
  }
  const level = (v: number) => v ? 55 + v * 40 : 0
  return `rgb(${level(Math.floor((n - 16) / 36))} ${level(Math.floor((n - 16) / 6) % 6)} ${level((n - 16) % 6)})`
}

/**
 * A line of a terminal's output (a CI log) in parts, each with its colour: SGR codes read, other escape codes dropped.
 * Backgrounds are left out: unreadable on one theme or the other.
 */
export function ansiParts(line: string): AnsiPart[] {
  if (!line.includes('\x1B'))
    return line ? [{ text: line }] : []
  const parts: AnsiPart[] = []
  let style: Omit<AnsiPart, 'text'> = {}
  let from = 0
  const add = (text: string) => text && parts.push({ ...style, text })
  for (const match of line.matchAll(CODES)) {
    add(line.slice(from, match.index))
    from = match.index + match[0].length
    if (match[2] !== 'm')
      continue
    const codes = match[1]!.split(/[;:]/).map(Number)
    for (let i = 0; i < codes.length; i++) {
      const c = codes[i]!
      if (c === 0) {
        style = {}
      }
      else if (c === 1) {
        style = { ...style, bold: true }
      }
      else if (c === 2) {
        style = { ...style, dim: true }
      }
      else if (c === 4) {
        style = { ...style, underline: true }
      }
      else if (c === 22) {
        style = { ...style, bold: undefined, dim: undefined }
      }
      else if (c === 24) {
        style = { ...style, underline: undefined }
      }
      else if (c === 39) {
        style = { ...style, color: undefined }
      }
      else if (c >= 30 && c <= 37) {
        style = { ...style, color: NAMES[c - 30] }
      }
      else if (c >= 90 && c <= 97) {
        style = { ...style, color: `bright-${NAMES[c - 90]}` }
      }
      else if (c === 38 || c === 48) {
        // 38;5;n or 38;2;r;g;b; the same after 48 is a background.
        const color = codes[i + 1] === 5 ? color256(codes[i + 2] ?? 0) : codes[i + 1] === 2 ? `rgb(${codes[i + 2] ?? 0} ${codes[i + 3] ?? 0} ${codes[i + 4] ?? 0})` : undefined
        i += codes[i + 1] === 5 ? 2 : 4
        if (c === 38 && color)
          style = { ...style, color }
      }
    }
  }
  add(line.slice(from))
  return parts
}
