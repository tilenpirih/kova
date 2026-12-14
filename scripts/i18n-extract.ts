import type { Messages } from './i18n-keys.ts'
// pnpm i18n:extract [--check] [--threshold=N] [--no-promote]: puts every translation key where it belongs and keeps
// each language's file in step with the code. Write t('English text') and run it; never name a key by hand.
//
//   t('…') in a .vue file           that component's own <i18n> block (local scope), until 3 components use it (see
//                                   below); then the shared catalog, and the calls become tg('…')
//   $t('…') anywhere, t('…') in .ts  the shared catalog i18n/locales/<code>.json (app/utils/i18n.ts, server/utils/i18n.ts)
//   <i18n-t keypath="…">            the shared catalog (the tag gets scope="global")
//
// After the blog post "Auto-generated i18n keys in Nuxt" (tilenpirih.com/blog/nuxt-i18n-auto-keys), as in TIM:
// - Keys are the English text, so `en` values are always the key. Other languages keep their value, else take a
//   translation of that key found elsewhere, else get `TODO_TRANSLATION: <key>` (shown as English meanwhile).
// - A key used through t() in N components (3; --threshold) whose translations agree moves to the shared catalog,
//   and back into the blocks when it drops below. A component whose translation differs keeps its own (a different
//   meaning: "Close" a dialog or a door). --no-promote keeps them all local.
// - Unused keys, empty blocks and composer lines nobody needs are removed; the `useI18n` lines are added after the
//   imports. Comments don't count as usage. Keys must be string literals (`t(name)` can't be found: a warning).
// - What it rewrites goes through ESLint's fixer in memory, so the result is what `pnpm lint` wants.
// --check writes nothing and fails if anything would change (test/i18n.test.ts runs it).
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join, relative } from 'node:path'
import process from 'node:process'
import { ESLint } from 'eslint'
import { CATALOG_DIR, defaultLocale, I18N_BLOCK, isTranslated, localeCodes, parseBlock, readJson, ROOT, serializeBlock, serializeCatalog, sourceFiles, TODO } from './i18n-keys.ts'

const args = process.argv.slice(2)
const check = args.includes('--check')
const promote = !args.includes('--no-promote')
const threshold = Number(args.find(a => a.startsWith('--threshold='))?.slice(12) ?? 3)

// The key is group 2 (group 1 the quote). Not template literals: `${}` in one would be a different key each time.
const LITERAL = String.raw`\(\s*(['"])((?:\\.|(?!\1).)*?)\1`
const LOCAL_T = new RegExp(String.raw`(?<![\w$.])t${LITERAL}`, 'g')
const GLOBAL_T = new RegExp(String.raw`(?<![\w$.])tg${LITERAL}`, 'g')
const DOLLAR_T = new RegExp(String.raw`(?<![\w.])\$t${LITERAL}`, 'g')
const ANY_T = new RegExp(String.raw`(?<![\w$.])\$?t${LITERAL}`, 'g')
const KEYPATH = /\bkeypath\s*=\s*(['"])((?:\\.|(?!\1).)*?)\1/g
const DYNAMIC_T = /(?<![\w$.])(?:\$?t|tg)\(\s*(?!['")])/
// An <i18n-t …> or <script …> opening tag, quote-aware: a `>` inside an attribute doesn't end it.
const I18N_T_TAG = /<(?:I18nT|i18n-t)\b(?:"[^"]*"|'[^']*'|[^>"'])*>/gi
const SCRIPT_TAG = /<script\b(?:"[^"]*"|'[^']*'|[^>"'])*>/gi
const BLOCK_TRAILING = /\n*<i18n(?![\w-])[^>]*>[\s\S]*?<\/i18n>\s*/i
// The composer lines this script owns. Someone's own destructuring with more in it (`const { t, locale } = …`) isn't one.
const MANAGED_LINE = /[ \t]*const \{ t(?:: tg)? \} = useI18n\(\s*(?:\{\s*useScope: '(?:local|global)'[^}]*\}\s*)?\);?\n?/g
const GLOBAL_LINE = /[ \t]*const \{([^}]*)\} = useI18n\(\{\s*useScope: 'global'[^}]*\}\);?\n?/g
const LOCAL_LINE = `const { t } = useI18n({ useScope: 'local' })`

/** A string literal's body as the runtime sees it: eslint may write "it's" as 'it\'s'. */
const unescape = (raw: string) => raw.replace(/\\(.)/g, (_, c: string) => (c === 'n' ? '\n' : c === 't' ? '\t' : c))

function keysIn(source: string, regex: RegExp) {
  return new Set([...source.matchAll(regex)].map(m => unescape(m[2]!)))
}

/** The code to look for usages in: no <i18n> block (its values aren't usages), no comments. */
function scannable(source: string) {
  return source
    .replace(new RegExp(I18N_BLOCK, 'gi'), '')
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/(^|[^:'"`\\])\/\/[^\n]*/g, '$1')
}

// A value per language for one key: the default language's is the key, never anything else.
type Values = Record<string, string>
const fresh = (code: string, key: string) => (code === defaultLocale ? key : TODO + key)
const valueFor = (code: string, key: string, kept?: string) => (code === defaultLocale ? key : kept || fresh(code, key))
const hasTranslation = (values: Values) => localeCodes.some(c => c !== defaultLocale && isTranslated(values[c]))
/** Compared over the languages actually translated, so a new language (all TODO) doesn't split agreeing components. */
const signature = (values: Values) => JSON.stringify(localeCodes.map(c => (c === defaultLocale || isTranslated(values[c]) ? values[c] : null)))
/** A real translation beats a placeholder; the key's own home beats a value carried over from where it was. */
function choose(code: string, key: string, own?: string, carried?: string) {
  if (code === defaultLocale)
    return key
  return [own, carried].find(isTranslated) ?? valueFor(code, key, own || carried)
}

interface Component {
  file: string
  original: string
  /** t() and tg() keys: where they live is this script's call. */
  candidates: Set<string>
  /** $t() and keypath keys: always the shared catalog. */
  global: Set<string>
  block: Messages
  /** It destructures more than t from its own useI18n (locale, setLocale): that line is kept and made local. */
  ownComposer: boolean
  ownLocal: boolean
}

function readComponent(file: string): Component {
  const original = readFileSync(file, 'utf8')
  const scan = scannable(original)
  if (DYNAMIC_T.test(scan))
    console.warn(`  WARN     ${relative(ROOT, file)}: t() with a key that isn't a string literal can't be extracted`)
  const ownComposer = [...scan.matchAll(/const\s*\{([^}]*)\}\s*=\s*useI18n\(\s*(\{[^}]*\})?/g)]
    .filter(m => !/useScope:\s*'global'/.test(m[2] ?? ''))
    .some(m => m[1]!.split(',').map(s => s.trim()).some(v => v && v !== 't' && !/^t\s*:\s*tg$/.test(v)))
  return {
    file,
    original,
    candidates: new Set([...keysIn(scan, LOCAL_T), ...keysIn(scan, GLOBAL_T)]),
    global: new Set([...keysIn(scan, DOLLAR_T), ...keysIn(scan, KEYPATH)]),
    block: parseBlock(original, file) ?? {},
    ownComposer,
    ownLocal: /useI18n\(\s*\{[^}]*useScope:\s*'local'/.test(scan),
  }
}

/** A component's own values for a key in its block; only other languages can differ (the default is the key). */
function blockValues(block: Messages, key: string): Values | null {
  if (!block[defaultLocale] || !(key in block[defaultLocale]))
    return null
  return Object.fromEntries(localeCodes.map(c => [c, valueFor(c, key, block[c]?.[key])]))
}

/** Which keys go to the shared catalog, and each one's agreed values. */
function decideGlobal(components: Component[], forced: Set<string>, catalog: Messages) {
  const globalKeys = new Set(forced)
  const globalValues = new Map<string, Values>()
  const defaults = (key: string) => Object.fromEntries(localeCodes.map(c => [c, fresh(c, key)]))
  const catalogValues = (key: string) => (key in (catalog[defaultLocale] ?? {}) ? Object.fromEntries(localeCodes.map(c => [c, valueFor(c, key, catalog[c]?.[key])])) : null)

  const usages = new Map<string, Values[]>()
  for (const component of components) {
    for (const key of component.candidates) {
      const values = blockValues(component.block, key) ?? catalogValues(key) ?? defaults(key)
      usages.set(key, [...usages.get(key) ?? [], values])
    }
  }
  // The most common translated values win; untranslated usages go along with them, differing translations don't.
  const analyse = (key: string, uses: Values[]) => {
    const bySignature = new Map<string, { values: Values, count: number }>()
    let untranslated = 0
    for (const values of uses) {
      if (!hasTranslation(values)) {
        untranslated++
        continue
      }
      const entry = bySignature.get(signature(values)) ?? { values, count: 0 }
      entry.count++
      bySignature.set(signature(values), entry)
    }
    const best = [...bySignature.values()].sort((a, b) => b.count - a.count)[0]
    const tied = !!best && [...bySignature.values()].some(e => e !== best && e.count === best.count)
    return { values: best?.values ?? defaults(key), agree: (best?.count ?? 0) + untranslated, tied }
  }
  for (const key of forced)
    globalValues.set(key, catalogValues(key) ?? analyse(key, usages.get(key) ?? []).values)
  if (promote) {
    for (const [key, uses] of usages) {
      if (globalKeys.has(key))
        continue
      const { values, agree, tied } = analyse(key, uses)
      if (agree < threshold)
        continue
      if (tied)
        console.warn(`  WARN     "${key}" is translated differently in as many components each way: the first goes to the catalog`)
      globalKeys.add(key)
      globalValues.set(key, values)
    }
  }
  return { globalKeys, globalValues }
}

/** Points each call at the composer its key resolves through here: tg for the catalog, t for this component's block. */
function rewriteCalls(body: string, globalKeys: Set<string>, localKeys: Set<string>) {
  return body.replace(new RegExp(String.raw`(?<![\w$.])(?:tg|t)${LITERAL}`, 'g'), (call, _quote, raw: string) => {
    const key = unescape(raw)
    return call.replace(/^tg?\(/, globalKeys.has(key) && !localKeys.has(key) ? 'tg(' : 't(')
  })
}

// An <i18n-t> with no scope would look in the nearest local composer and warn on every render: its keys are global.
function scopeKeypathTags(body: string) {
  return body.replace(I18N_T_TAG, tag =>
    !/\bkeypath\s*=/.test(tag) || /\bscope\s*=/.test(tag) ? tag : tag.replace(/^<(?:I18nT|i18n-t)\b/i, '$& scope="global"'))
}

/** The lines after the imports of <script setup> (one is made if there's none). ESLint moves defineProps above them. */
function insertAfterImports(body: string, lines: string[]) {
  const setup = [...body.matchAll(SCRIPT_TAG)].find(m => /\bsetup\b/.test(m[0]))
  if (!setup)
    return `<script setup lang="ts">\n${lines.join('\n')}\n</script>\n\n${body}`
  const at = setup.index + setup[0].length
  const imports = body.slice(at).match(/^(?:\s*import\b[\s\S]*?(?:from\s+['"][^'"]+['"]|['"][^'"]+['"])[^\S\n]*(?:;[^\S\n]*)?\n)+/)
  const end = at + (imports?.[0].length ?? 0)
  return `${body.slice(0, end)}${imports ? '' : '\n'}${lines.join('\n')}\n${body.slice(end)}`
}

const extrasOf = (vars: string) => vars.split(',').map(s => s.trim()).filter(v => v && v !== 't' && !/^t\s*:\s*tg$/.test(v))
function globalLine(usesGlobal: boolean, extras: string[]) {
  const members = [...(usesGlobal ? ['t: tg'] : []), ...extras]
  return members.length ? `const { ${members.join(', ')} } = useI18n({ useScope: 'global' })` : null
}

function rebuild(component: Component, globalKeys: Set<string>, globalValues: Map<string, Values>, catalog: Messages) {
  const { original, block, candidates } = component
  const localKeys = new Set<string>()
  let usesGlobal = false
  for (const key of candidates) {
    // A global key stays local here only if this component translates it differently on purpose.
    const own = blockValues(block, key)
    if (!globalKeys.has(key) || (own && hasTranslation(own) && signature(own) !== signature(globalValues.get(key)!)))
      localKeys.add(key)
    else
      usesGlobal = true
  }
  // Keys leaving the catalog for this block take their translations along.
  const carried: Messages = Object.fromEntries(localeCodes.map(c => [c, {}]))
  for (const key of localKeys) {
    if (!globalKeys.has(key) && key in (catalog[defaultLocale] ?? {})) {
      for (const code of localeCodes)
        carried[code]![key] = catalog[code]?.[key] ?? ''
    }
  }

  let body = original.replace(BLOCK_TRAILING, '\n').replace(/\s+$/, '\n')
  body = scopeKeypathTags(rewriteCalls(body, globalKeys, localKeys))
  if (component.ownComposer) {
    // Its own useI18n (locale, setLocale) stays; t goes into it, made local, when it has local keys.
    const extras: string[] = []
    body = body.replace(MANAGED_LINE, '').replace(GLOBAL_LINE, (_, vars: string) => {
      extras.push(...extrasOf(vars).filter(v => !extras.includes(v)))
      return ''
    })
    if (localKeys.size) {
      body = body.replace(/const\s*\{([^}]*)\}\s*=\s*useI18n\(/, (line, vars: string) => {
        const members = vars.split(',').map(s => s.trim()).filter(Boolean)
        return members.includes('t') ? line : `const { t, ${members.join(', ')} } = useI18n(`
      })
      if (!component.ownLocal)
        body = /useI18n\(\s*\)/.test(body) ? body.replace(/useI18n\(\s*\)/, `useI18n({ useScope: 'local' })`) : body.replace(/useI18n\(\s*\{/, `useI18n({ useScope: 'local', `)
    }
    const line = globalLine(usesGlobal, extras)
    if (line) {
      const own = body.match(/^([ \t]*)const \{[^}]*\} = useI18n\(/m)
      body = own ? `${body.slice(0, own.index)}${own[1]}${line}\n${body.slice(own.index)}` : insertAfterImports(body, [line])
    }
  }
  else {
    const extras: string[] = []
    for (const m of body.matchAll(GLOBAL_LINE))
      extras.push(...extrasOf(m[1]!).filter(v => !extras.includes(v)))
    const lines = [...(localKeys.size ? [LOCAL_LINE] : []), ...[globalLine(usesGlobal, extras)].filter(l => l !== null)]
    // The first composer line is replaced where it stands (no churn), any others dropped; new ones after the imports.
    let replaced = false
    body = body.replace(new RegExp(`${MANAGED_LINE.source}|${GLOBAL_LINE.source}`, 'g'), match => {
      if (replaced || !lines.length)
        return ''
      replaced = true
      const indent = match.match(/^[ \t]*/)![0]
      return lines.map(l => indent + l).join('\n') + (match.endsWith('\n') ? '\n' : '')
    })
    if (!replaced && lines.length)
      body = insertAfterImports(body, lines)
  }
  if (!localKeys.size)
    return body.replace(/\s+$/, '\n')
  const messages: Messages = Object.fromEntries(localeCodes.map(code => [code, Object.fromEntries([...localKeys].map(key =>
    [key, choose(code, key, block[code]?.[key], carried[code]![key])]))]))
  return `${body.replace(/\s*$/, '\n')}\n${serializeBlock(messages)}`
}

// --- read ---
const components = sourceFiles(['app'], ['.vue']).map(readComponent)
const scripts = sourceFiles(['app', 'server'], ['.ts']).map(file => {
  const source = readFileSync(file, 'utf8')
  const scan = scannable(source)
  if (/(?<![\w$.])\$t\(\s*(?!['")])/.test(scan) && !file.endsWith('i18n.ts'))
    console.warn(`  WARN     ${relative(ROOT, file)}: $t() with a key that isn't a string literal can't be extracted`)
  return { file, keys: keysIn(scan, ANY_T) }
})
const catalog: Messages = Object.fromEntries(localeCodes.map(code => [code, readJson(join(CATALOG_DIR, `${code}.json`))]))

const forced = new Set([...components.flatMap(c => [...c.global]), ...scripts.flatMap(s => [...s.keys])])
const { globalKeys, globalValues } = decideGlobal(components, forced, catalog)

// vue-i18n reads `@` as a linked message and `|` as plural forms: a key with either by accident fails to compile.
for (const key of new Set([...globalKeys, ...components.flatMap(c => [...c.candidates])])) {
  if (/@(?!')/.test(key.replace(/\{'@'\}/g, '')))
    console.warn(`  WARN     "${key}": write @ as {'@'} (vue-i18n reads it as a linked message)`)
}

// --- write ---
const changes: { file: string, content: string }[] = []
let eslint: ESLint | undefined
for (const component of components) {
  let content = rebuild(component, globalKeys, globalValues, catalog)
  if (content === component.original)
    continue
  eslint ??= new ESLint({ fix: true, cwd: ROOT })
  const [result] = await eslint.lintText(content, { filePath: component.file })
  content = result?.output ?? content
  if (content !== component.original)
    changes.push({ file: component.file, content })
}
const sortedGlobal = [...globalKeys].sort()
for (const code of localeCodes) {
  const file = join(CATALOG_DIR, `${code}.json`)
  const content = serializeCatalog(Object.fromEntries(sortedGlobal.map(key => [key, choose(code, key, catalog[code]?.[key], globalValues.get(key)?.[code])])))
  if (content !== (existsSync(file) ? readFileSync(file, 'utf8') : null))
    changes.push({ file, content })
}

for (const { file, content } of changes) {
  if (!check)
    writeFileSync(file, content)
  console.log(`  ${check ? 'differs ' : 'updated '} ${relative(ROOT, file)}`)
}
// What the files hold now (or would, with --check).
const final = (file: string, fallback: () => string) => changes.find(x => x.file === file)?.content ?? fallback()
const componentTexts = components.map(c => final(c.file, () => c.original))
const catalogTexts = localeCodes.map(code => final(join(CATALOG_DIR, `${code}.json`), () => readFileSync(join(CATALOG_DIR, `${code}.json`), 'utf8')))
const todos = [...componentTexts, ...catalogTexts].reduce((n, text) => n + text.split(`"${TODO}`).length - 1, 0)
const blocks = componentTexts.filter(text => I18N_BLOCK.test(text)).length
console.log(`\n${check ? 'Checked' : 'Done'}: ${changes.length} file(s) ${check ? 'out of date' : 'changed'}; ${blocks} component block(s), ${globalKeys.size} shared key(s) in ${localeCodes.join(', ')}; ${todos} value(s) still TODO_TRANSLATION.`)
if (check && changes.length) {
  console.log('Run pnpm i18n:extract.')
  process.exit(1)
}
