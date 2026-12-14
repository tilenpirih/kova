import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { it } from 'node:test'
import { CATALOG_DIR, isTranslated, localeCodes, parseBlock, sourceFiles } from '../scripts/i18n-keys.ts'
import { rawStrings } from '../scripts/i18n-raw.ts'
import { $t, listOf, withLocale } from '../server/utils/i18n.ts'

it('has no text outside t(), $t() or <i18n-t>', () => {
  const raw = rawStrings()
  assert.deepEqual(raw.map(r => `${r.file}:${r.line} ${r.text}`), [])
})

it('has every component\'s keys and the shared catalog up to date (pnpm i18n:extract)', () => {
  execFileSync(process.execPath, ['scripts/i18n-extract.ts', '--check'], { stdio: 'pipe' })
})

// Every value a language has, from the shared catalogs and each component's <i18n> block.
function translations() {
  const all: { where: string, code: string, key: string, value: string }[] = []
  for (const code of localeCodes) {
    for (const [key, value] of Object.entries(JSON.parse(readFileSync(join(CATALOG_DIR, `${code}.json`), 'utf8')) as Record<string, string>))
      all.push({ where: `${code}.json`, code, key, value })
  }
  for (const file of sourceFiles(['app'], ['.vue'])) {
    for (const [code, messages] of Object.entries(parseBlock(readFileSync(file, 'utf8'), file) ?? {})) {
      for (const [key, value] of Object.entries(messages))
        all.push({ where: file, code, key, value })
    }
  }
  return all.filter(t => isTranslated(t.value))
}

it('keeps every placeholder of a key in its translations, and plural forms as the language counts them', () => {
  const names = (text: string) => [...new Set(text.match(/\{'[^']*'\}|\{\w+\}/g) ?? [])].sort()
  const forms: Record<string, number> = { en: 2, sl: 4 }
  for (const t of translations()) {
    assert.deepEqual(names(t.value), names(t.key), `${t.where} (${t.code}): ${t.key}`)
    if (t.key.includes(' | '))
      assert.equal(t.value.split('|').length, forms[t.code] ?? 2, `${t.where} (${t.code}) plural forms: ${t.key}`)
    else
      assert.ok(!t.value.includes(' | '), `${t.where} (${t.code}) has plural forms its key hasn't: ${t.key}`)
  }
})

it('translates on the server as the app does: params, literals, plurals by the language\'s rules', () => {
  assert.equal($t('No such user'), 'No such user')
  assert.equal($t('No such user', {}, 'sl'), 'Tega uporabnika ni')
  assert.equal($t('Too many attempts. Try again in {count} min.', { count: 3 }, 'sl'), 'Preveč poskusov. Poskusite znova čez 3 min.')
  // A key no catalog has reads as itself, its placeholders filled.
  assert.equal($t('Not a key {x}', { x: 1 }, 'sl'), 'Not a key 1')
  const key = '{count} issue | {count} issues'
  assert.equal($t(key, { count: 1 }), '1 issue')
  assert.equal($t(key, { count: 0 }), '0 issues')
  assert.equal($t(key, { count: 7 }), '7 issues')
  // Slovenian's four forms: 1 (and 101), 2, 3–4, the rest.
  const catalogs = JSON.parse(readFileSync(join(CATALOG_DIR, 'sl.json'), 'utf8')) as Record<string, string>
  const plural = Object.keys(catalogs).find(k => k.includes(' | ') && isTranslated(catalogs[k]))
  assert.ok(plural, 'sl.json has a translated plural')
  const want = catalogs[plural!]!.split('|').map(f => f.trim())
  const fill = (form: string, count: number) => form.replace(/\{count\}/g, String(count))
  for (const [count, form] of [[1, 0], [101, 0], [2, 1], [3, 2], [4, 2], [5, 3], [0, 3], [11, 3]] as const)
    assert.equal($t(plural!, { count }, 'sl'), fill(want[form]!, count), `${count}`)
})

it('answers a background job in its person\'s language', () => {
  assert.equal(withLocale('sl', () => $t('No such user')), 'Tega uporabnika ni')
  assert.equal(withLocale('xx', () => $t('No such user')), 'No such user')
  assert.equal(withLocale(null, () => $t('No such user')), 'No such user')
  assert.equal(withLocale('sl', () => listOf(['a', 'b', 'c'])), 'a, b in c')
  assert.equal(listOf(['a', 'b', 'c'], 'en'), 'a, b, and c')
})
