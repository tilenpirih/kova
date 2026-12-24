import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, before, test } from 'node:test'
import { parseTemplate, templatesAt } from '../server/utils/templates.ts'
import './t.ts'

let dir = ''
const git = (...args: string[]) => execFileSync('git', ['-C', dir, '-c', 'user.name=t', '-c', 'user.email=t@t', ...args], { encoding: 'utf8' }).trim()
function commit(files: Record<string, string>) {
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(join(dir, path, '..'), { recursive: true })
    writeFileSync(join(dir, path), text)
  }
  git('add', '-A')
  git('commit', '-qm', 'files')
  return git('rev-parse', 'HEAD')
}
before(() => {
  dir = mkdtempSync(join(tmpdir(), 'kova-templates-'))
  git('init', '-q')
})
after(() => rmSync(dir, { recursive: true, force: true }))

test('front matter: name, title, labels as a list or a string', () => {
  const bug = parseTemplate('bug_report.md', '---\r\nname: Bug report\r\nabout: Something broke\r\ntitle: "[Bug] "\r\nlabels: bug, triage\r\nassignees: ""\r\n---\r\n\r\n## What happened\r\n')
  assert.deepEqual({ ...bug, body: bug.body.trim() }, { file: 'bug_report.md', name: 'Bug report', about: 'Something broke', title: '[Bug] ', labels: ['bug', 'triage'], assignees: [], body: '## What happened' })
  assert.deepEqual(parseTemplate('a.md', '---\nlabels: [x, y]\n---\nhi').labels, ['x', 'y'])
})

test('without front matter, or a broken one', () => {
  assert.equal(parseTemplate('feature-request.md', 'Tell us').name, 'feature request')
  assert.equal(parseTemplate('feature-request.md', 'Tell us').body, 'Tell us')
  assert.equal(parseTemplate('x.md', '---\nname: [\n---\ntext').body, 'text')
  assert.equal(parseTemplate('x.md', '---\njust words\n---\ntext').name, 'x')
})

test('the files at a commit: the folder that has some, else the top', async () => {
  const none = commit({ 'README.md': 'hi' })
  assert.deepEqual(await templatesAt(join(dir, '.git'), none), { issues: [], pull: '' })
  const top = commit({ 'ISSUE_TEMPLATE.md': 'one', 'pull_request_template.md': 'top' })
  const atTop = await templatesAt(join(dir, '.git'), top)
  assert.deepEqual(atTop.issues.map(i => i.body), ['one'])
  assert.equal(atTop.pull, 'top')
  const sha = commit({ '.github/ISSUE_TEMPLATE/bug.md': '---\nname: Bug\n---\nb', '.github/ISSUE_TEMPLATE/config.yml': 'blank_issues_enabled: false', '.github/ISSUE_TEMPLATE/idea.md': 'i', '.github/PULL_REQUEST_TEMPLATE.md': 'inside' })
  const inside = await templatesAt(join(dir, '.git'), sha)
  assert.deepEqual(inside.issues.map(i => i.name), ['Bug', 'idea'])
  assert.equal(inside.pull, 'inside')
})
