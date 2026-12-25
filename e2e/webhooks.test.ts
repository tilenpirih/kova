import type { AddressInfo } from 'node:net'
import type { Ask, Site } from './site.ts'
import assert from 'node:assert/strict'
import { createHmac } from 'node:crypto'
import { createServer } from 'node:http'
import { after, before, test } from 'node:test'
import { commit, startSite, until } from './site.ts'

// Webhooks as whoever listens gets them: a repository's, and an organization's for every repository in it.

interface Got { path: string, event: string, body: Record<string, any>, signed: boolean }

let site: Site
let ann: Ask, ben: Ask
const got: Got[] = []
const receiver = createServer((req, res) => {
  let text = ''
  req.setEncoding('utf8').on('data', chunk => text += chunk).on('end', () => {
    const signature = `sha256=${createHmac('sha256', 'a secret').update(text).digest('hex')}`
    got.push({ path: req.url!, event: String(req.headers['x-github-event']), body: JSON.parse(text), signed: req.headers['x-hub-signature-256'] === signature })
    res.end('heard')
  })
})
const at = (path: string) => `http://127.0.0.1:${(receiver.address() as AddressInfo).port}/${path}`
const heard = (path: string, event: string) => got.filter(g => g.path === `/${path}` && g.event === event)

before(async () => {
  await new Promise<void>(resolve => receiver.listen(0, '127.0.0.1', resolve))
  site = await startSite()
  ann = await site.person('ann')
  ben = await site.person('ben')
  await ann('POST', '/api/orgs', { name: 'team' })
  await ann('POST', '/api/orgs', { name: 'inner', parent: 'team' })
  for (const [owner, name] of [['team', 'api'], ['team/inner', 'deep'], ['ann', 'own']])
    await ann('POST', '/api/repos', { owner, name, private: true, readme: true })
})
after(async () => {
  await site.stop()
  receiver.close()
})

test('an organization\'s webhook hears of its repositories and its subgroups\', a repository\'s of its own', async () => {
  const org = '/api/owners/team/actions/hooks'
  const { id } = await ann('POST', org, { url: at('org'), secret: 'a secret', events: ['push', 'issues'] })
  await ann('POST', '/api/repos/team/api/hooks', { url: at('repo'), events: ['push'], format: 'slack' })
  assert.deepEqual(heard('org', 'ping').map(g => [g.signed, g.body.hook.type, g.body.organization.login]), [[true, 'Organization', 'team']])
  assert.equal(heard('repo', 'ping').length, 1)

  for (const repo of ['team/api', 'team/inner/deep', 'ann/own'])
    await commit(ann, repo, 'main', { 'a.txt': repo })
  await ann('POST', `/api/repos/${encodeURIComponent('team/inner')}/deep/issues`, { title: 'Deep down' })
  await until(async () => heard('org', 'push').length === 2 && heard('org', 'issues').length === 1 && heard('repo', 'push').length === 1, 'the deliveries')
  assert.deepEqual(heard('org', 'push').map(g => g.body.repository.full_name).sort(), ['team/api', 'team/inner/deep'])
  assert.equal(heard('org', 'issues')[0]!.body.issue.title, 'Deep down')
  assert.match(heard('repo', 'push')[0]!.body.text, /ann pushed 1 commit to/)
  assert.ok(got.filter(g => g.path === '/org').every(g => g.signed))

  // Its log, one of them again, paused, gone.
  const log = await ann('GET', `${org}/${id}`)
  assert.deepEqual(log.map((d: { event: string }) => d.event).sort(), ['issues', 'ping', 'push', 'push'])
  await ann('POST', `${org}/${id}`, { action: 'redeliver', delivery: log[0].id })
  assert.equal(got.filter(g => g.path === '/org').length, 5)
  await ann('POST', `${org}/${id}`, { action: 'active', active: false })
  await commit(ann, 'team/api', 'main', { 'b.txt': 'b' })
  await until(async () => heard('repo', 'push').length === 2, 'the repository\'s own')
  assert.equal(got.filter(g => g.path === '/org').length, 5)
  await ann('DELETE', `${org}/${id}`)
  assert.deepEqual(await ann('GET', org), [])
})

test('only an organization\'s owners see and change its webhooks, and only an admin points one inside', async () => {
  const org = '/api/owners/team/actions/hooks'
  const { id } = await ann('POST', org, { url: at('kept'), events: ['push'] })
  await ann('POST', '/api/owners/team/members', { name: 'ben', role: 'member' })
  for (const [method, path, body] of [['GET', org], ['POST', org, { url: 'https://example.com', events: ['push'] }], ['GET', `${org}/${id}`], ['DELETE', `${org}/${id}`]] as const)
    await assert.rejects(ben(method, path, body), { status: 403 }, `${method} ${path}`)
  await ann('POST', '/api/owners/team/members', { name: 'ben', role: 'owner' })
  await assert.rejects(ben('POST', org, { url: at('inside'), events: ['push'] }), { status: 400 })
  // One of an organization's isn't the repository's to change, nor the other way round.
  await assert.rejects(ann('DELETE', `/api/repos/team/api/hooks/${id}`), { status: 404 })
  assert.equal((await ben('GET', org)).length, 1)
})

test('an issue deleted: a webhook hears of it, without its text', async () => {
  await ann('POST', '/api/repos/ann/own/hooks', { url: at('own'), events: ['issues'] })
  const { number } = await ann('POST', '/api/repos/ann/own/issues', { title: 'Oops', body: 'my password is hunter2' })
  await until(async () => heard('own', 'issues').length === 1, 'the opened issue')
  await ann('DELETE', `/api/repos/ann/own/issues/${number}`)
  await until(async () => heard('own', 'issues').length === 2, 'the deleted issue')
  const { action, issue, sender } = heard('own', 'issues')[1]!.body
  assert.deepEqual([action, issue.number, issue.title, issue.body, sender.login], ['deleted', number, 'Oops', '', 'ann'])
})
