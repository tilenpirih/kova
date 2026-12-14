// What the i18n scripts share: the languages (i18n/i18n.locales.json, as nuxt.config.ts reads them), where keys live,
// and a flat view of every key for export and import (pnpm i18n:export, i18n:import).
//
// Keys live in two places, both written by pnpm i18n:extract:
//   a component's own <i18n> block (.vue)   location: its path with dots   app/components/IssueMenu.vue → app.components.IssueMenu
//   the shared catalog (i18n/locales/*.json)  location: i18n.locales
// An exported key is `<location>-<key>`; import builds the same strings from the files and matches them exactly, so a
// value goes back where it came from without guessing where a `-` splits.
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { extname, join, relative, sep } from 'node:path'
import process from 'node:process'

export const ROOT = process.cwd()
export const CATALOG_DIR = join(ROOT, 'i18n', 'locales')
export const EXPORT_DIR = join(ROOT, 'exported_keys')
export const TODO = 'TODO_TRANSLATION: '
export const CATALOG_LOCATION = 'i18n.locales'
const SEP = '-'
const SKIP = new Set(['node_modules', '.nuxt', '.output', '.git', 'dist', '.data', '.cache'])

export const I18N_BLOCK = /<i18n(?![\w-])[^>]*>[\s\S]*?<\/i18n>/i

const config = JSON.parse(readFileSync(join(ROOT, 'i18n', 'i18n.locales.json'), 'utf8')) as { defaultLocale: string, locales: { code: string }[] }
export const defaultLocale = config.defaultLocale
export const localeCodes = config.locales.map(l => l.code)

export type Messages = Record<string, Record<string, string>>

/** Filled by a person: there, not empty, and not the placeholder extract leaves. */
export const isTranslated = (value: unknown): value is string => typeof value === 'string' && value !== '' && !value.startsWith(TODO)

export function readJson(file: string): Record<string, string> {
  try {
    return JSON.parse(readFileSync(file, 'utf8'))
  }
  catch {
    return {}
  }
}

/** Every file under `dirs` with one of `extensions`, sorted. */
export function sourceFiles(dirs: string[], extensions: string[]) {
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

/** A component's <i18n> block as JSON; throws rather than let a broken one be rewritten (and its translations lost). */
export function parseBlock(content: string, file: string): Messages | null {
  const block = content.match(I18N_BLOCK)
  if (!block)
    return null
  try {
    return JSON.parse(block[0].replace(/^<i18n(?![\w-])[^>]*>/i, '').replace(/<\/i18n>$/i, ''))
  }
  catch (error) {
    throw new Error(`${relative(ROOT, file)}: its <i18n> block isn't valid JSON (${(error as Error).message})`)
  }
}

/** A block as extract writes it: languages in their order, keys sorted, two spaces. */
const sortKeys = (messages: Record<string, string>) => Object.fromEntries(Object.keys(messages).sort().map(key => [key, messages[key]!]))
export function serializeBlock(messages: Messages) {
  const out = Object.fromEntries(localeCodes.map(code => [code, sortKeys(messages[code] ?? {})]))
  return `<i18n lang="json">\n${JSON.stringify(out, null, 2)}\n</i18n>\n`
}

/** A catalog file as extract writes it. */
export const serializeCatalog = (messages: Record<string, string>) => `${JSON.stringify(sortKeys(messages), null, 2)}\n`

export interface Target { kind: 'block' | 'catalog', file?: string, key: string }

/**
 * Every key flattened for export: `targets` says where each flat key goes back to, `values` holds each language's
 * value by flat key, `blocks` the components' parsed blocks, `catalog` the shared one.
 */
export function collect() {
  const targets = new Map<string, Target>()
  const values: Messages = Object.fromEntries(localeCodes.map(code => [code, {}]))
  const blocks = new Map<string, Messages>()
  const add = (location: string, key: string, target: Target, value: (code: string) => string | undefined) => {
    const flat = `${location}${SEP}${key}`
    targets.set(flat, target)
    for (const code of localeCodes)
      values[code]![flat] = value(code) ?? ''
  }
  for (const file of sourceFiles(['app'], ['.vue'])) {
    const messages = parseBlock(readFileSync(file, 'utf8'), file)
    if (!messages)
      continue
    blocks.set(file, messages)
    const location = relative(ROOT, file).replace(/\.vue$/, '').split(sep).join('.')
    for (const key of new Set(localeCodes.flatMap(code => Object.keys(messages[code] ?? {}))))
      add(location, key, { kind: 'block', file, key }, code => messages[code]?.[key])
  }
  const catalog: Messages = Object.fromEntries(localeCodes.map(code => [code, readJson(join(CATALOG_DIR, `${code}.json`))]))
  for (const key of new Set(localeCodes.flatMap(code => Object.keys(catalog[code]!))))
    add(CATALOG_LOCATION, key, { kind: 'catalog', key }, code => catalog[code]![key])
  return { targets, values, blocks, catalog }
}
