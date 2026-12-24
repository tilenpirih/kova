import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, before, test } from 'node:test'
import { parseForm, parseTemplate, templatesAt } from '../server/utils/templates.ts'
import { formBody, freshAnswers, unanswered } from '../shared/utils/issueForm.ts'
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
  assert.deepEqual(await templatesAt(join(dir, '.git'), none), { issues: [], blank: true, links: [], pull: '' })
  const top = commit({ 'ISSUE_TEMPLATE.md': 'one', 'pull_request_template.md': 'top' })
  const atTop = await templatesAt(join(dir, '.git'), top)
  assert.deepEqual(atTop.issues.map(i => i.body), ['one'])
  assert.equal(atTop.pull, 'top')
  const sha = commit({ '.github/ISSUE_TEMPLATE/bug.md': '---\nname: Bug\n---\nb', '.github/ISSUE_TEMPLATE/config.yml': 'blank_issues_enabled: false\ncontact_links:\n  - name: Forum\n    url: https://forum.example\n    about: Ask there\n  - name: Bad\n    url: javascript:alert(1)\n', '.github/ISSUE_TEMPLATE/ask.yml': 'name: Ask\nbody:\n  - type: input\n    id: q\n    attributes: { label: What }\n', '.github/ISSUE_TEMPLATE/broken.yml': 'name: [', '.github/ISSUE_TEMPLATE/idea.md': 'i', '.github/PULL_REQUEST_TEMPLATE.md': 'inside' })
  const inside = await templatesAt(join(dir, '.git'), sha)
  assert.deepEqual(inside.issues.map(i => i.name), ['Ask', 'Bug', 'idea'])
  assert.equal(inside.issues[0]!.fields![0]!.label, 'What')
  assert.equal(inside.blank, false)
  assert.deepEqual(inside.links, [{ name: 'Forum', url: 'https://forum.example', about: 'Ask there' }])
  assert.equal(inside.pull, 'inside')
})

test('an issue form: its questions; what isn\'t one is left out', () => {
  const form = parseForm('bug.yml', `name: Bug
description: Something broke
title: "[Bug] "
labels: [bug, triage]
body:
  - type: markdown
    attributes: { value: "Thanks for **writing**." }
  - type: input
    id: version
    attributes: { label: Version, placeholder: "1.2", description: Which one }
    validations: { required: true }
  - type: dropdown
    id: version
    attributes: { label: Browser, options: [Firefox, Chrome, 11], default: 1 }
  - type: textarea
    id: log
    attributes: { label: Log, render: shell }
  - type: checkboxes
    attributes: { label: Terms, options: [{ label: I agree, required: true }, { label: News }] }
  - type: dropdown
    attributes: { label: No options }
  - type: upload
    attributes: { label: A file }
  - nonsense
`)!
  assert.deepEqual([form.name, form.about, form.title, form.labels], ['Bug', 'Something broke', '[Bug] ', ['bug', 'triage']])
  assert.deepEqual(form.fields!.map(f => [f.type, f.id, f.required]), [['markdown', 'field-0', false], ['input', 'version', true], ['dropdown', 'version-', false], ['textarea', 'log', false], ['checkboxes', 'field-4', false], ['textarea', 'field-6', false]])
  assert.equal(form.fields![2]!.value, 'Chrome')
  assert.deepEqual(form.fields![2]!.options.map(o => o.label), ['Firefox', 'Chrome', '11'])
  assert.equal(form.fields![3]!.render, 'shell')
  assert.deepEqual(form.fields![4]!.options, [{ label: 'I agree', required: true }, { label: 'News', required: false }])
  for (const source of ['', 'just words', '- a list', 'body: 5', 'name: [', 'body:\n  - type: markdown\n    attributes: { value: hi }'])
    assert.equal(parseForm('x.yml', source), undefined)
})

test('its answers: what\'s missing, and the issue\'s text', () => {
  const { fields } = parseForm('bug.yml', `body:
  - { type: input, id: a, attributes: { label: Version }, validations: { required: true } }
  - { type: textarea, id: b, attributes: { label: Log, render: shell } }
  - { type: dropdown, id: c, attributes: { label: Where, options: [Here, There], multiple: true, default: 0 } }
  - { type: checkboxes, id: d, attributes: { label: Terms, options: [{ label: I agree, required: true }, { label: News }] } }
  - { type: input, id: e, attributes: { label: More } }
`)!
  const answers = freshAnswers(fields!)
  assert.deepEqual(answers, { a: '', b: '', c: ['Here'], d: [], e: '' })
  assert.deepEqual(unanswered(fields!, answers).map(f => f.id), ['a', 'd'])
  Object.assign(answers, { a: ' 1.2 ', b: 'x\n```\ny', c: ['Here', 'There'], d: ['I agree'] })
  assert.deepEqual(unanswered(fields!, answers), [])
  assert.equal(formBody(fields!, answers), '### Version\n\n1.2\n\n### Log\n\n````shell\nx\n```\ny\n````\n\n### Where\n\nHere, There\n\n### Terms\n\n- [x] I agree\n- [ ] News\n\n### More\n\n_No response_')
})
