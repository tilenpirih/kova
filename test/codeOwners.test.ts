import assert from 'node:assert/strict'
import { it } from 'node:test'
import { ownersOf, parseCodeOwners } from '../server/utils/codeOwners.ts'

const owns = (text: string, ...paths: string[]) => ownersOf(parseCodeOwners(text), paths)

it('code owners: the last rule that matches a file wins', () => {
  const file = `# who answers for what
*           @mira
*.ts        @bob @acme/web   # the scripts
/docs/      ann@acme.com
/docs/api/*
[Section]
^[Optional][2] @nobody
`
  assert.deepEqual(owns(file, 'README.md'), ['@mira'])
  assert.deepEqual(owns(file, 'src/deep/a.ts', 'b.ts'), ['@bob', '@acme/web'])
  assert.deepEqual(owns(file, 'docs/a.ts'), ['ann@acme.com'])
  assert.deepEqual(owns(file, 'docs/api/x.md'), [], 'a rule with no one takes it back')
  assert.deepEqual(owns(file, 'docs/api/v1/x.md'), ['ann@acme.com'], 'docs/api/* is its own files alone')
  assert.deepEqual(owns(file, 'src/docs/x.md', 'a.ts'), ['@mira', '@bob', '@acme/web'])
})

it('code owners: folders, depth, spaces, odd characters', () => {
  assert.deepEqual(owns('apps/ @a', 'x/apps/y.js', 'apps/deep/er/y.js'), ['@a'])
  assert.deepEqual(owns('apps/ @a', 'apps'), [], 'a file of that name is not the folder')
  assert.deepEqual(owns('/build @a', 'build/x', 'build'), ['@a'])
  assert.deepEqual(owns('/build @a', 'src/build/x'), [])
  assert.deepEqual(owns('src/**/test.js @a', 'src/test.js'), ['@a'])
  assert.deepEqual(owns('src/**/test.js @a', 'src/a/b/test.js'), ['@a'])
  assert.deepEqual(owns('**/logs @a', 'deep/logs/x', 'logs/y'), ['@a'])
  assert.deepEqual(owns('my\\ files/ @a', 'my files/x'), ['@a'])
  assert.deepEqual(owns('a+b(1).txt @a', 'a+b(1).txt'), ['@a'])
  assert.deepEqual(owns('a+b(1).txt @a', 'aab1.txt'), [])
  assert.deepEqual(owns('v?.md @a', 'v1.md'), ['@a'])
  assert.deepEqual(owns('*/*/*/*/*/*/*/*/x @a', 'a/b/c/d/e/f/g/h/x', 'a/b/x'), ['@a'], 'however many stars')
})
