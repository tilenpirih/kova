// node scripts/i18n-raw.ts: words people read that aren't translated yet; test/i18n.test.ts fails on any. It looks at
// - a component's template: text between tags, static attributes people read (title, text, label, aria-label …), and
//   string literals in its expressions (`{{ a ? 'Yes' : 'No' }}`, `:headline="…"`) that read as words
// - script: toasts, `title:`/`text:`/`label:`… with a plain string, sentences (a capital, then a space), and in the
//   app lowercase phrases of plain words ('asked for changes')
// - server: error messages (`statusMessage:`/`message:` with a plain string or a template)
// Text only a machine reads (a code sample, a URL, a key's name) goes in ALLOWED, or is written as a binding; a line
// that stays English on purpose (a commit message, a protocol's text) says why in a `// i18n: …` comment; a file that
// only machines read is in MACHINE. The API's own docs (defineRouteMeta) are English, as its field names are.
// ponytail: regular expressions over the source, not a parser: misses text built at runtime, as the post says.
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { extname, join, relative } from 'node:path'
import process from 'node:process'

const ROOT = process.cwd()
const SKIP = new Set(['node_modules', '.nuxt', '.output', '.git', 'dist', '.data', '.cache'])
/** A component's own <i18n> block (wordbake's, for the odd word that means something else there): not text on the page. */
const I18N_BLOCK = /<i18n(?![\w-])[^>]*>[\s\S]*?<\/i18n>/i

/** Every file under `dirs` with one of `extensions`, sorted. */
function sourceFiles(dirs: string[], extensions: string[]) {
  const found: string[] = []
  const walk = (dir: string) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const path = join(dir, entry.name)
      if (entry.isDirectory()) {
        if (!SKIP.has(entry.name) && !entry.name.startsWith('.'))
          walk(path)
      }
      else if (extensions.includes(extname(entry.name)) && !entry.name.endsWith('.d.ts')) {
        found.push(path)
      }
    }
  }
  for (const dir of dirs) {
    if (existsSync(join(ROOT, dir)))
      walk(join(ROOT, dir))
  }
  return found.sort()
}

/** Text that stays as it is in every language: names, code, symbols. */
export const ALLOWED = new Set([
  'Kova',
  'GitHub',
  'GitLab',
  'Gitea',
  'Forgejo',
  'Google',
  'Markdown',
  'MCP',
  'OpenID Connect',
  'SSH',
  'HTTPS',
  'HTTP',
  'LFS',
  'CSV',
  'README',
  'URL',
  'Gitea\'s act_runner',
  'LDAP',
  'CI/CD',
  'surface-container', // a theme colour's name
])

/** Files whose text only machines (and the people debugging them) read. */
const MACHINE = [
  'server/utils/mcp.ts', // AI assistants
  'server/api/mcp.ts',
  'server/api/actions/[...rpc].post.ts', // runners
  'server/api/actions_pipeline/[...path].ts',
  'server/routes/twirp/[...path].ts',
  'server/utils/protobuf.ts',
  'server/utils/runnerProtocol.ts',
  'server/utils/workflows.ts', // workflow files' errors and step names, as GitHub's
  'server/api/health.get.ts', // monitoring
  'server/plugins/ssh.ts', // git over SSH: no language comes with it
  'server/routes/[owner]/[repo]/info/lfs/[...path].ts', // git-lfs
  'server/utils/chat.ts', // what chat webhooks post, to everyone in the channel
  'server/utils/webhooks.ts',
]

const HUMAN_ATTRIBUTES = ['title', 'text', 'label', 'placeholder', 'hint', 'subtitle', 'aria-label', 'alt', 'messages', 'error-messages', 'no-data-text', 'loading-text', 'prefix', 'suffix', 'tooltip', 'confirm-text', 'cancel-text', 'header', 'headline']
/** Bound attributes whose strings are never read: classes, styles, routes. */
const CODE_ATTRIBUTES = /^(?::|v-bind:)(?:class|style|to|href|src|key|id|name|type|autocomplete|accept|pattern)$/
const LITERAL = /(?<![\\\w])(['"`])((?:\\.|(?!\1)[^\n])*)\1/g
/** A capitalised word ('Someone') or a phrase of plain words ('and more'): text, as an identifier ('pull_request') isn't. */
const WORDS = /^[A-Z] ?[a-z]|^[a-z][a-z']*(?: [a-z][a-z'’]*[,.:;!?]?)+$/
const TAG = /<(\/?)([\w-]+)((?:\s|\/)(?:"[^"]*"|'[^']*'|[^>"'])*)?>/g
const ATTRIBUTE = /(?:^|\s)([:@#]?[\w.:-]+)\s*=\s*(["'])([\s\S]*?)\2/g
const HAS_WORD = /\p{L}{2}/u

export interface Raw { file: string, line: number, text: string }

const lineAt = (source: string, index: number) => source.slice(0, index).split('\n').length
// A host or an address (a placeholder's example) is the same in every language.
const allowed = (text: string) => !HAS_WORD.test(text.replace(/\$\{[^}]*\}/g, '')) || ALLOWED.has(text.trim()) || /^[\w-]+(?:\.[\w-]+)+(?:\/\S*)?$/.test(text.trim())

/** Literals in a template expression (`at`: where it starts in `template`) that read as words, not t('…')'s key. */
function expressionRaw(file: string, template: string, expression: string, at: number, found: Raw[]) {
  for (const m of expression.matchAll(LITERAL)) {
    const text = m[2]!
    const outside = text.replace(/\$\{[^}]*\}/g, 'x').trim()
    // A template literal with words between its values (`${n} more`) is a sentence too.
    if (/\$?tg?\(\s*$/.test(expression.slice(0, m.index)) || allowed(text) || !(WORDS.test(outside) || (m[1] === '`' && /\p{L}{2,}[,.:;!?)]*\s+\(?\p{L}|\s\p{L}{2,}/u.test(outside))))
      continue
    found.push({ file, line: lineAt(template, at + m.index), text })
  }
}

function templateRaw(file: string, source: string, found: Raw[]) {
  // Everything but the template: blank it out, keeping the line count.
  const blank = (m: string) => m.replace(/[^\n]/g, ' ')
  const template = source
    .replace(/<script\b[\s\S]*?<\/script>/gi, blank)
    .replace(/<style\b[\s\S]*?<\/style>/gi, blank)
    .replace(I18N_BLOCK, blank)
    .replace(/<!--[\s\S]*?-->/g, blank)
  let last = 0
  let pre = 0
  for (const tag of template.matchAll(TAG)) {
    const between = template.slice(last, tag.index).replace(/\{\{[\s\S]*?\}\}/g, ' ')
    if (!pre && !allowed(between))
      found.push({ file, line: lineAt(template, last + between.search(/\S/)), text: between.trim().replace(/\s+/g, ' ') })
    last = tag.index + tag[0].length
    // What's inside <pre> and <code> is code (a command, a config line).
    if (['pre', 'code', 'kbd'].includes(tag[2]!.toLowerCase()))
      pre += tag[1] ? -1 : 1
    for (const attribute of (tag[3] ?? '').matchAll(ATTRIBUTE)) {
      const [, name = '', , value = ''] = attribute
      if (HUMAN_ATTRIBUTES.includes(name) && !allowed(value))
        found.push({ file, line: lineAt(template, tag.index), text: `${name}="${value}"` })
      else if (/^(?::|v-bind:|v-|@)/.test(name) && !CODE_ATTRIBUTES.test(name) && !/^v-(?:if|else-if|show|for|model|slot)\b/.test(name))
        expressionRaw(file, template, value, tag.index, found)
    }
  }
  for (const m of template.matchAll(/\{\{([\s\S]*?)\}\}/g))
    expressionRaw(file, template, m[1]!, m.index, found)
}

function scriptRaw(file: string, source: string, found: Raw[]) {
  const blank = (m: string) => m.replace(/[^\n]/g, ' ')
  const code = source
    .replace(/^.*\/\/ i18n: .*$/gm, blank)
    .replace(/defineRouteMeta\(\{[\s\S]*?\n\}\)/g, blank)
    .replace(/<template\b[\s\S]*<\/template>/i, blank)
    .replace(/<style\b[\s\S]*?<\/style>/gi, blank)
    .replace(I18N_BLOCK, m => m.replace(/[^\n]/g, ' '))
    .replace(/\/\*[\s\S]*?\*\//g, m => m.replace(/[^\n]/g, ' '))
    .replace(/(^|[^:'"`\\])\/\/[^\n]*/g, '$1')
  const app = file.startsWith('app/')
  const patterns = [
    // toast.success('Saved'), toast.error('…')
    /\btoast\.\w+\(\s*(['"`])((?:\\.|(?!\1).)+)\1/g,
    // { title: 'Settings' } and the like, a plain string
    /\b(?:title|text|label|subtitle|hint|placeholder|description|statusMessage|message|error|feature)\s*:\s*(['"`])((?:\\.|(?!\1).)+)\1/g,
    // `error.value = 'Something went wrong'`, return 'A sentence.': a capital, letters, a space, more
    /(['"`])([A-Z](?:[a-z'-]|\\')*[,.:;]?(?: (?:\\.|(?!\1)[\w'’,.:;!?(){}$/-])+)+)\1/g,
    // 'asked for changes on': plain lowercase words (classes and identifiers have a hyphen, digit or underscore)
    ...app ? [/(?<![\\\w])(['"`])([a-z][a-z']*(?: [a-z][a-z'’]*[,.:;!?]?)+)\1/g] : [],
    // 'owner/name.git, clonable without the app': a path or name, then three plain words or more
    ...app ? [/(?<![\\\w])(['"`])([a-z][\w'./-]*[,.:;]?(?: [a-z][a-z'’]*[,.:;!?]?){3,})\1/g] : [],
  ]
  for (const pattern of patterns) {
    for (const m of code.matchAll(pattern)) {
      const text = m[2]!
      // Already a key (t('…'), $t('…')), or a machine's string: a path, a URL, SQL, a header.
      const before = code.slice(Math.max(0, m.index - 4), m.index + m[0].indexOf(m[1]!))
      const line = code.slice(code.lastIndexOf('\n', m.index) + 1, code.indexOf('\n', m.index))
      if (/\$?tg?\(\s*$/.test(before) || /^\s*import\b/.test(line) || allowed(text) || /^(?:\/|https?:|SELECT |INSERT |UPDATE |DELETE |WITH |CREATE |ALTER |[a-z_]+\.)/.test(text))
        continue
      found.push({ file, line: lineAt(code, m.index), text })
    }
  }
}

/** Every untranslated string, by file and line. */
export function rawStrings(): Raw[] {
  const found: Raw[] = []
  for (const path of sourceFiles(['app'], ['.vue'])) {
    const source = readFileSync(path, 'utf8')
    const file = relative(ROOT, path)
    templateRaw(file, source, found)
    scriptRaw(file, source, found)
  }
  for (const path of sourceFiles(['app', 'server'], ['.ts'])) {
    if (!MACHINE.includes(relative(ROOT, path)))
      scriptRaw(relative(ROOT, path), readFileSync(path, 'utf8'), found)
  }
  // A line once: a pattern may see the same string twice.
  return found.filter((r, i) => found.findIndex(o => o.file === r.file && o.line === r.line && o.text === r.text) === i)
}

if (import.meta.main) {
  const found = rawStrings()
  for (const r of found)
    console.log(`${r.file}:${r.line}  ${r.text}`)
  console.log(`\n${found.length} untranslated string(s) in ${new Set(found.map(r => r.file)).size} file(s)`)
}
