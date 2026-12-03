import assert from 'node:assert/strict'
import { it } from 'node:test'
import { languageOf, languageStats } from '../server/utils/languages.ts'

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
