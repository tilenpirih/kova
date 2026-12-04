import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, it } from 'node:test'
import { languageOf, languageStats, repoLanguages } from '../server/utils/languages.ts'

it('languageOf: file names, the longest extension, and the likeliest of the ambiguous ones', () => {
  assert.equal(languageOf('src/app.ts')?.name, 'TypeScript')
  assert.equal(languageOf('types/index.d.ts')?.name, 'TypeScript')
  assert.equal(languageOf('App.VUE')?.name, 'Vue')
  assert.equal(languageOf('include/x.h')?.name, 'C')
  assert.equal(languageOf('Dockerfile')?.name, 'Dockerfile')
  assert.equal(languageOf('README.md')?.name, 'Markdown')
  assert.equal(languageOf('x.inc'), undefined)
  assert.equal(languageOf('.gitignore')?.name, 'Ignore List')
  assert.equal(languageOf('LICENSE')?.type, 'prose')
})

it('languageStats: programming and markup by bytes, vendored and docs out, the long tail as Other', () => {
  const stats = languageStats([
    { path: 'src/a.ts', size: 700 },
    { path: 'src/b.py', size: 200 },
    { path: 'web/site.css', size: 100 },
    { path: 'package.json', size: 5000 },
    { path: 'README.md', size: 5000 },
    { path: 'node_modules/x/index.js', size: 9000 },
    { path: 'docs/guide.rb', size: 9000 },
    { path: 'public/app.min.js', size: 9000 },
  ])
  assert.deepEqual(stats.map(l => [l.name, l.percent]), [['TypeScript', 70], ['Python', 20], ['CSS', 10]])
  assert.equal(stats[0]!.color, '#3178c6')

  const many = languageStats(['a.ts', 'b.py', 'c.go', 'd.rs', 'e.rb', 'f.java', 'g.c', 'h.swift'].map((path, i) => ({ path, size: 1000 - i })))
  assert.equal(many.length, 7)
  assert.equal(many.at(-1)!.name, 'Other')
  assert.equal(Math.round(many.reduce((a, l) => a + l.percent, 0)), 100)
  assert.deepEqual(languageStats([{ path: 'notes.txt', size: 10 }]), [])
})

it('languageStats: .gitattributes\' linguist-* attributes win over the defaults', () => {
  const names = (files: Parameters<typeof languageStats>[0]) => languageStats(files).map(l => l.name)
  // Vendored, generated or documentation: left out; unset: counted even where the default leaves it out.
  assert.deepEqual(names([{ path: 'src/a.ts', size: 10 }, { path: 'src/gen.py', size: 90, attributes: { generated: true } }]), ['TypeScript'])
  assert.deepEqual(names([{ path: 'vendor/lib.go', size: 10, attributes: { vendored: false } }]), ['Go'])
  assert.deepEqual(names([{ path: 'docs/x.rb', size: 10, attributes: { documentation: false } }]), ['Ruby'])
  // A language by name or alias, any case; detectable makes data count, and -detectable takes code out.
  assert.deepEqual(names([{ path: 'a.foo', size: 10, attributes: { language: 'rust' } }, { path: 'b.h', size: 5, attributes: { language: 'cpp' } }]), ['Rust', 'C++'])
  assert.deepEqual(names([{ path: 'data.json', size: 10, attributes: { detectable: true } }, { path: 'x.ts', size: 10, attributes: { detectable: false } }]), ['JSON'])
})

it('repoLanguages: reads .gitattributes at the commit, from the folder each one is in', async () => {
  const work = mkdtempSync(join(tmpdir(), 'langs-'))
  after(() => rmSync(work, { recursive: true, force: true }))
  const sh = (...args: string[]) => execFileSync('git', ['-C', work, '-c', 'user.name=t', '-c', 'user.email=t@t', ...args], { encoding: 'utf8' }).trim()
  sh('init', '-q', '-b', 'main')
  mkdirSync(join(work, 'lib'))
  mkdirSync(join(work, 'vendor'))
  writeFileSync(join(work, '.gitattributes'), '*.inc linguist-language=PHP\nvendor/kept.go -linguist-vendored\n')
  writeFileSync(join(work, 'lib/.gitattributes'), 'gen.ts linguist-generated\n')
  writeFileSync(join(work, 'a.inc'), 'x'.repeat(100))
  writeFileSync(join(work, 'vendor/kept.go'), 'x'.repeat(60))
  writeFileSync(join(work, 'vendor/other.go'), 'x'.repeat(500))
  writeFileSync(join(work, 'lib/gen.ts'), 'x'.repeat(500))
  writeFileSync(join(work, 'lib/main.ts'), 'x'.repeat(50))
  sh('add', '.')
  sh('commit', '-qm', 'x')
  const stats = await repoLanguages(join(work, '.git'), sh('rev-parse', 'HEAD'))
  assert.deepEqual(stats.map(l => [l.name, l.bytes]), [['PHP', 100], ['Go', 60], ['TypeScript', 50]])
})
