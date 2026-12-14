// pnpm i18n:import [--dry-run] [--all] [code …]: the values edited in exported_keys/<code>.json back into the
// components' <i18n> blocks and the shared catalog, each where it came from (scripts/i18n-keys.ts). Values still
// empty or TODO_TRANSLATION are skipped unless --all. Keys the code no longer has are reported and skipped.
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join, relative } from 'node:path'
import process from 'node:process'
import { CATALOG_DIR, collect, EXPORT_DIR, I18N_BLOCK, isTranslated, localeCodes, readJson, ROOT, serializeBlock, serializeCatalog } from './i18n-keys.ts'

const args = process.argv.slice(2)
const dryRun = args.includes('--dry-run')
const all = args.includes('--all')
const wanted = args.filter(a => !a.startsWith('--'))
const codes = wanted.length ? localeCodes.filter(c => wanted.includes(c)) : localeCodes

const { targets, blocks, catalog } = collect()
const touched = new Set<string>()
let applied = 0
let skipped = 0
for (const code of codes) {
  const file = join(EXPORT_DIR, `${code}.json`)
  if (!existsSync(file))
    continue
  for (const [flat, value] of Object.entries(readJson(file))) {
    const target = targets.get(flat)
    if (!target) {
      console.warn(`  WARN     ${code}.json: "${flat}" isn't in the code any more`)
      continue
    }
    if (!all && !isTranslated(value)) {
      skipped++
      continue
    }
    const messages = target.kind === 'block' ? blocks.get(target.file!)! : catalog
    if (messages[code]![target.key] === value)
      continue
    messages[code]![target.key] = value
    touched.add(target.kind === 'block' ? target.file! : join(CATALOG_DIR, `${code}.json`))
    applied++
  }
}
for (const file of touched) {
  const code = localeCodes.find(c => file === join(CATALOG_DIR, `${c}.json`))
  const content = code ? serializeCatalog(catalog[code]!) : readFileSync(file, 'utf8').replace(I18N_BLOCK, serializeBlock(blocks.get(file)!).trimEnd())
  if (!dryRun)
    writeFileSync(file, content)
  console.log(`  ${dryRun ? 'would    ' : 'updated  '}${relative(ROOT, file)}`)
}
console.log(`\n${dryRun ? 'Dry run' : 'Done'}: ${applied} value(s) in ${touched.size} file(s)${skipped ? `, ${skipped} untranslated skipped` : ''}.`)
