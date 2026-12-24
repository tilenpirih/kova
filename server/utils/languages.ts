import * as linguist from 'linguist-languages'
import { git, memo, treeEntry } from './git.ts'

export interface Language { name: string, color: string, bytes: number, percent: number }

// GitHub's bar: programming and markup languages only (JSON, YAML and Markdown are data and prose), from Linguist's
// own list (linguist-languages), so names and colours match what people know from there.
interface Entry { name: string, type: string, color?: string, extensions?: readonly string[], filenames?: readonly string[], aliases?: readonly string[] }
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

let index: { byName: Map<string, Entry>, byExt: Map<string, Entry>, byLanguage: Map<string, Entry> } | undefined
function lookup() {
  if (index)
    return index
  const byName = new Map<string, Entry>()
  const byExt = new Map<string, Entry>()
  const named = new Map(ALL.map(l => [l.name, l]))
  // What `linguist-language=` may say: a name or an alias, any case, spaces as dashes (Emacs-Lisp, cpp).
  const byLanguage = new Map<string, Entry>()
  for (const l of ALL) {
    for (const alias of [l.name, l.name.replace(/ /g, '-'), ...l.aliases ?? []])
      byLanguage.set(alias.toLowerCase(), l)
  }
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
  return index = { byName, byExt, byLanguage }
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

/**
 * What a repo's .gitattributes says of a file, as GitHub reads it: true where the attribute is set, false where it's
 * unset (`-linguist-vendored`), left out where it says nothing.
 */
export interface LinguistAttributes { vendored?: boolean, generated?: boolean, documentation?: boolean, detectable?: boolean, language?: string }

/** Bytes per language, biggest first; past the sixth, and under 0.5% each, they're folded into Other. */
export function languageStats(files: { path: string, size: number, attributes?: LinguistAttributes }[]): Language[] {
  const bytes = new Map<Entry, number>()
  for (const f of files) {
    const a = f.attributes ?? {}
    // Set: left out. Unset: counted, even in a folder that is left out by default (vendor/, docs/ …).
    const flags = [a.vendored, a.generated, a.documentation]
    if (flags.includes(true) || (!flags.includes(false) && SKIP.test(f.path)))
      continue
    const l = (a.language && lookup().byLanguage.get(a.language.toLowerCase())) || languageOf(f.path)
    if (l && (a.detectable ?? COUNTED.has(l.type)))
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
    const files: { path: string, size: number, attributes?: LinguistAttributes }[] = out.split('\0').filter(Boolean).flatMap(line => {
      const tab = line.indexOf('\t')
      const [mode, type, , size] = line.slice(0, tab).split(/ +/)
      return type === 'blob' && mode !== '120000' ? [{ path: line.slice(tab + 1), size: Number(size) || 0 }] : []
    })
    // Only a repo with a .gitattributes can say anything: then git reads them all, at this commit, in one go.
    if (files.some(f => f.path === '.gitattributes' || f.path.endsWith('/.gitattributes'))) {
      // check-attr --source is git 2.40's; on an older git the bar just doesn't read them.
      const said = await linguistAttributes(dir, commit, files.map(f => f.path)).catch(() => new Map<string, LinguistAttributes>())
      for (const f of files)
        f.attributes = said.get(f.path)
    }
    return languageStats(files)
  })
}

const ATTRIBUTES = ['linguist-vendored', 'linguist-generated', 'linguist-documentation', 'linguist-detectable', 'linguist-language']

/** The linguist-* attributes .gitattributes give these paths at `commit`; a path they say nothing about is left out. */
export async function linguistAttributes(dir: string, commit: string, paths: string[]) {
  // <path> NUL <attribute> NUL <value> NUL, for each path and attribute: set, unset, unspecified or a value.
  const out = await git(dir, ['check-attr', `--source=${commit}`, '-z', '--stdin', ...ATTRIBUTES], { input: `${paths.join('\0')}\0`, maxBuffer: 64 * 1024 * 1024 })
  const said = new Map<string, LinguistAttributes>()
  const parts = out.split('\0')
  for (let i = 0; i + 2 < parts.length; i += 3) {
    const [path = '', attribute = '', value = ''] = parts.slice(i, i + 3)
    if (value === 'unspecified')
      continue
    const a = said.get(path) ?? {}
    const key = attribute.slice('linguist-'.length) as keyof LinguistAttributes
    if (key === 'language')
      a.language = value
    else
      a[key] = value !== 'unset' && value !== 'false'
    said.set(path, a)
  }
  return said
}

// What package managers and build tools write, as Linguist knows them: nobody reviews it line by line.
const GENERATED = /(?:^|\/)(?:package-lock\.json|npm-shrinkwrap\.json|yarn\.lock|pnpm-lock\.yaml|bun\.lockb?|deno\.lock|composer\.lock|Cargo\.lock|Gemfile\.lock|Pipfile\.lock|poetry\.lock|uv\.lock|go\.sum|flake\.lock|pubspec\.lock|mix\.lock|Podfile\.lock|Package\.resolved)$|\.min\.(?:js|css)$|\.(?:js|css)\.map$|\.pb\.go$|_pb2\.py$/

/**
 * The changed files a program wrote, which a diff shows folded: by their name, or as .gitattributes says
 * (`linguist-generated`, `-linguist-generated`). `changes`: the git command whose diff it is; `sha`: the newer side.
 */
export async function generatedFiles(dir: string, sha: string, changes: string[]) {
  const paths = (await git(dir, [...changes.slice(0, 1), '--name-only', '-z', ...changes.slice(1)])).split('\0').filter(Boolean)
  // ponytail: only a .gitattributes at the top counts here; a folder's own does for the language bar.
  const said = await treeEntry(dir, sha, '.gitattributes') ? await linguistAttributes(dir, sha, paths).catch(() => undefined) : undefined
  return paths.filter(path => said?.get(path)?.generated ?? GENERATED.test(path))
}
