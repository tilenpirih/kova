// pnpm i18n:export [--untranslated] [code …]: every key flattened into exported_keys/<code>.json, to translate there
// (by hand or with an assistant) and bring back with pnpm i18n:import. Change the values only, never the keys.
// --untranslated: only the keys some language still lacks, each in every language so the English travels along.
import { mkdirSync, writeFileSync } from 'node:fs'
import { join, relative } from 'node:path'
import process from 'node:process'
import { collect, defaultLocale, EXPORT_DIR, isTranslated, localeCodes, ROOT } from './i18n-keys.ts'

const args = process.argv.slice(2)
const untranslated = args.includes('--untranslated')
const wanted = args.filter(a => !a.startsWith('--'))
const codes = wanted.length ? localeCodes.filter(c => wanted.includes(c)) : localeCodes
if (!codes.length) {
  console.error(`No such language: ${wanted.join(', ')} (there are ${localeCodes.join(', ')})`)
  process.exit(1)
}

const { values } = collect()
const keys = Object.keys(values[defaultLocale]!)
  .filter(key => !untranslated || localeCodes.some(c => c !== defaultLocale && !isTranslated(values[c]![key])))
  .sort()
mkdirSync(EXPORT_DIR, { recursive: true })
for (const code of codes) {
  const file = join(EXPORT_DIR, `${code}.json`)
  writeFileSync(file, `${JSON.stringify(Object.fromEntries(keys.map(key => [key, values[code]![key] ?? ''])), null, 2)}\n`)
  console.log(`  wrote    ${relative(ROOT, file)} (${keys.length} keys)`)
}
console.log(`\nEdit the values in exported_keys/, then pnpm i18n:import.`)
