// Patterns for branches and files, as people write them in workflows and CODEOWNERS. Anyone who can push writes one, so
// it's never left to a regular expression alone: `*a*a*a*a*b` against a long name of a's keeps one busy for minutes,
// and the server with it. Plain node: test/glob.test.ts.

/** One character `test` takes, or with `many` any number of them, none too. `source`: the same as a regular expression. */
interface Step { source: string, test: (char: string) => boolean, many?: boolean }
/** Steps that belong together, which may be left out as a whole. */
export interface Piece { steps: Step[], optional?: boolean }
export interface Matcher { test: (text: string) => boolean }

export const literal = (text: string) => text.replace(/[.*+?^$|(){}[\]\\/]/g, '\\$&')

/** This character. */
export const char = (c: string): Piece => ({ steps: [{ source: literal(c), test: x => x === c }] })
/** One of a class (`[a-z0-9]`); throws if it isn't one. */
export function oneOf(source: string): Piece {
  const set = new RegExp(`^${source}$`)
  return { steps: [{ source, test: x => set.test(x) }] }
}
const any: Step = { source: '.', test: () => true }
const inName: Step = { source: '[^/]', test: x => x !== '/' }
const slash = char('/').steps[0]!

/** `**`: anything. */
export const ANYTHING: Piece = { steps: [{ ...any, many: true }] }
/** `*`: anything but a slash. */
export const IN_NAME: Piece = { steps: [{ ...inName, many: true }] }
/** `?` in a gitignore-like pattern: one character of a name. */
export const ONE_IN_NAME: Piece = { steps: [inName] }
/** `**` and a slash: any folders, none too. */
export const FOLDERS: Piece = { steps: [{ ...any, many: true }, slash], optional: true }
/** After a folder's name: anything in it, or nothing more. */
export const INSIDE: Piece = { steps: [slash, { ...any, many: true }], optional: true }

/** None or one of it. */
export const maybe = (piece: Piece): Piece => ({ ...piece, optional: true })
/** One or more of it. What takes any number of something takes no more by being repeated. */
export const repeated = (piece: Piece): Piece => piece.steps.length > 1 || piece.steps[0]!.many ? piece : { ...piece, steps: [piece.steps[0]!, { ...piece.steps[0]!, many: true }] }

/** Whether a text is these pieces, from its start to its end. */
export function matcher(pieces: Piece[]): Matcher {
  // A regular expression tries each way to split the text between its stars: with two that's soon done, and quicker
  // than walking. One at the very end takes the rest whatever it is.
  if (pieces.slice(0, -1).filter(p => p.steps.some(s => s.many)).length <= 2) {
    const source = pieces.map(({ steps, optional }) => {
      const all = steps.map(s => s.many ? `${s.source}*` : s.source).join('')
      return optional ? `(?:${all})?` : all
    }).join('')
    return new RegExp(`^${source}$`, 's')
  }
  const steps: (Step & { skipTo?: number })[] = []
  for (const piece of pieces) {
    const skipTo = piece.optional ? { skipTo: steps.length + piece.steps.length } : {}
    steps.push(...piece.steps.map((s, i) => i ? s : { ...s, ...skipTo }))
  }
  return { test: text => walk(steps, text) }
}

/** Every place in the pattern the text so far can have reached, a character at a time: no longer than text × pattern. */
function walk(steps: (Step & { skipTo?: number })[], text: string) {
  let now = new Set<number>()
  const reach = (set: Set<number>, at: number) => {
    const step = steps[at]
    // Before the check: a star still going on is in the set without having come in by its piece's start.
    if (step?.skipTo)
      reach(set, step.skipTo)
    if (set.has(at))
      return
    set.add(at)
    if (step?.many)
      reach(set, at + 1)
  }
  reach(now, 0)
  for (let i = 0; i < text.length && now.size; i++) {
    const next = new Set<number>()
    for (const at of now) {
      const step = steps[at]
      if (!step?.test(text[i]!))
        continue
      if (step.many)
        next.add(at)
      reach(next, at + 1)
    }
    now = next
  }
  return now.has(steps.length)
}
