import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { it } from 'node:test'
import { rawStrings } from '../scripts/i18n-raw.ts'
import { listOf } from '../server/utils/i18n.ts'

const TODO = 'TODO_TRANSLATION: '

it('has no text outside t() or <i18n-t>', () => {
  const raw = rawStrings()
  assert.deepEqual(raw.map(r => `${r.file}:${r.line} ${r.text}`), [])
})

it('has the catalogs up to date (pnpm i18n:extract)', () => {
  execFileSync(process.execPath, ['node_modules/wordbake/dist/cli.mjs', 'extract', '--check'], { stdio: 'pipe' })
})

it('keeps every placeholder of a key in its translations, and plural forms as the language counts them', () => {
  const names = (text: string) => [...new Set(text.match(/\{'[^']*'\}|\{\w+\}/g) ?? [])].sort()
  const forms: Record<string, number> = { en: 2, sl: 4 }
  for (const code of Object.keys(forms)) {
    for (const [key, value] of Object.entries(JSON.parse(readFileSync(`i18n/locales/${code}.json`, 'utf8')) as Record<string, string>)) {
      if (!value || value.startsWith(TODO))
        continue
      assert.deepEqual(names(value), names(key), `${code}: ${key}`)
      if (key.includes(' | '))
        assert.equal(value.split('|').length, forms[code], `${code} plural forms: ${key}`)
      else
        assert.ok(!value.includes(' | '), `${code} has plural forms its key hasn't: ${key}`)
    }
  }
})

it('writes lists as the language does', () => {
  assert.equal(listOf(['a', 'b', 'c'], 'sl'), 'a, b in c')
  assert.equal(listOf(['a', 'b', 'c'], 'en'), 'a, b, and c')
})
