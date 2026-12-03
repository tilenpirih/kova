import * as linguist from 'linguist-languages'
import { git, memo } from './git.ts'

export interface Language { name: string, color: string, bytes: number, percent: number }

// GitHub's bar: programming and markup languages only (JSON, YAML and Markdown are data and prose), from Linguist's
// own list (linguist-languages), so names and colours match what people know from there.
interface Entry { name: string, type: string, color?: string, extensions?: readonly string[], filenames?: readonly string[] }
const ALL = Object.values(linguist) as unknown as Entry[]
const COUNTED = new Set(['programming', 'markup'])
// Extensions several languages claim; GitHub decides by reading the file, this by what's likeliest. '' counts nowhere.
const LIKELIEST: Record<string, string> = {
  '.h': 'C',
  '.m': 'Objective-C',
  '.pl': 'Perl',
  '.md': 'Markdown',
  '.cs': 'C#',
  '.r': 'R',
  '.v': 'Verilog',
  '.sql': 'SQL',
  '.html': 'HTML',
  '.rs': 'Rust',
  '.php': 'PHP',
  '.ml': 'OCaml',
  '.fs': 'F#',
  '.asm': 'Assembly',
  '.s': 'Assembly',
  '.f': 'Fortran',
  '.cl': 'OpenCL',
  '.d': 'D',
  '.re': 'Reason',
  '.ex': 'Elixir',
  '.cls': 'Apex',
  '.inc': '',
}
// Vendored, built and documentation folders, minified and lock files: GitHub leaves them out of the bar too.
const SKIP = /(?:^|\/)(?:node_modules|vendor|vendors|third[-_]?party|bower_components|dist|build|out|target|coverage|\.yarn|__pycache__|\.?venv|docs?|documentation|examples?)\/|\.min\.(?:js|css)$|(?:^|\/)(?:package-lock\.json|yarn\.lock|pnpm-lock\.yaml)$/i

let index: { byName: Map<string, Entry>, byExt: Map<string, Entry> } | undefined
function lookup() {
  if (index)
    return index
  const byName = new Map<string, Entry>()
  const byExt = new Map<string, Entry>()
  const named = new Map(ALL.map(l => [l.name, l]))
  // A language whose main extension it is beats one that merely accepts it (.ts is TypeScript's, not XML's).
  for (const primary of [true, false]) {
    for (const l of ALL) {
      for (const ext of (primary ? l.extensions?.slice(0, 1) : l.extensions) ?? []) {
        if (!byExt.has(ext.toLowerCase()))
          byExt.set(ext.toLowerCase(), l)
      }
    }
  }
  for (const [ext, name] of Object.entries(LIKELIEST)) {
    if (name)
      byExt.set(ext, named.get(name)!)
    else
      byExt.delete(ext)
  }
  for (const l of ALL) {
    for (const f of l.filenames ?? [])
      byName.set(f.toLowerCase(), l)
  }
  return index = { byName, byExt }
}

/** The language of a path by its file name, else its longest known extension (`.d.ts` before `.ts`). */
export function languageOf(path: string) {
  const { byName, byExt } = lookup()
  const base = path.slice(path.lastIndexOf('/') + 1).toLowerCase()
  const exact = byName.get(base)
  if (exact)
    return exact
  for (let i = base.indexOf('.', 1); i !== -1; i = base.indexOf('.', i + 1)) {
    const l = byExt.get(base.slice(i))
    if (l)
      return l
  }
}

/** Bytes per language, biggest first; past the sixth, and under 0.5% each, they're folded into Other. */
export function languageStats(files: { path: string, size: number }[]): Language[] {
  const bytes = new Map<Entry, number>()
  for (const f of files) {
    const l = SKIP.test(f.path) ? undefined : languageOf(f.path)
    if (l && COUNTED.has(l.type))
      bytes.set(l, (bytes.get(l) ?? 0) + f.size)
  }
  const total = [...bytes.values()].reduce((a, b) => a + b, 0)
  if (!total)
    return []
  const sorted = [...bytes].sort((a, b) => b[1] - a[1])
  const shown = sorted.filter(([, n], i) => i < 6 && n / total >= 0.005)
  const other = total - shown.reduce((a, [, n]) => a + n, 0)
  const percent = (n: number) => Math.round(n / total * 1000) / 10
  return [
    ...shown.map(([l, n]) => ({ name: l.name, color: l.color ?? '#8b949e', bytes: n, percent: percent(n) })),
    ...(other ? [{ name: 'Other', color: '#8b949e', bytes: other, percent: percent(other) }] : []),
  ]
}

const kept = memo<Language[]>(64)

/** The languages at a commit (a full SHA): every blob's size from one `ls-tree`, kept, since it never changes. */
export function repoLanguages(dir: string, commit: string) {
  return kept(`${dir}\0${commit}`, async () => {
    // <mode> SP <type> SP <object> SP <size, padded> TAB <path> NUL; submodules (commit) and symlinks don't count.
    const out = await git(dir, ['ls-tree', '-r', '-l', '-z', commit], { maxBuffer: 64 * 1024 * 1024 })
    const files = out.split('\0').filter(Boolean).flatMap(line => {
      const tab = line.indexOf('\t')
      const [mode, type, , size] = line.slice(0, tab).split(/ +/)
      return type === 'blob' && mode !== '120000' ? [{ path: line.slice(tab + 1), size: Number(size) || 0 }] : []
    })
    return languageStats(files)
  })
}
