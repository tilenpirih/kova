import assert from 'node:assert/strict'
import { existsSync, globSync, readFileSync } from 'node:fs'
import { test } from 'node:test'

// Nitro's auto-imports (server/utils, h3, wordbake's getLocale) are declared as globals for the whole project, so
// vue-tsc lets a page call one, and the browser then says "x is not defined".
const SERVER = '.nuxt/types/nitro-imports.d.ts'
const CLIENT = '.nuxt/types/imports.d.ts'
const names = (file: string) => new Set([...readFileSync(file, 'utf8').matchAll(/const (\w+): typeof import/g)].map(m => m[1]!))

test('the pages call nothing that only the server has', { skip: !existsSync(SERVER) || !existsSync(CLIENT) }, () => {
  const client = names(CLIENT)
  assert.ok(client.has('ref'), 'the client\'s list was read')
  const server = [...names(SERVER)].filter(n => n.length > 1 && !client.has(n))
  assert.ok(server.includes('getLocale'), 'the server\'s list was read')
  const wrong: string[] = []
  for (const file of globSync('app/**/*.{vue,ts}')) {
    const code = readFileSync(file, 'utf8').replace(/\/\*[\s\S]*?\*\/|<!--[\s\S]*?-->|(?<!:)\/\/.*/g, '')
    const called = new Set([...code.matchAll(/(?<![\w.$'"-])(\w+)\(/g)].map(m => m[1]!))
    for (const name of server) {
      // Its own function of that name, a parameter or an import is fine.
      if (called.has(name) && !new RegExp(String.raw`(?:function|const|let|import|\{|,|\() *${name}\b(?!\()`).test(code) && !new RegExp(String.raw`function ${name}\(`).test(code))
        wrong.push(`${file}: ${name}()`)
    }
  }
  assert.deepEqual(wrong, [])
})
