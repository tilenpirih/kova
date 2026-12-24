import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, it } from 'node:test'
import { promisify } from 'node:util'
import { cloneBare } from '../server/utils/git.ts'
import { outbound, publicAddresses } from '../server/utils/outbound.ts'
import './t.ts'

const seen: { url?: string, method?: string, host?: string, body: string, length?: string }[] = []
const server = createServer(async (req, res) => {
  let body = ''
  for await (const chunk of req)
    body += chunk
  seen.push({ url: req.url, method: req.method, host: req.headers.host, body, length: req.headers['content-length'] })
  if (req.url === '/moved')
    return res.writeHead(302, { location: 'http://127.0.0.1/' }).end('gone')
  if (req.url === '/empty')
    return res.writeHead(204).end()
  res.writeHead(200, { 'x-a': 'b', 'set-cookie': ['a=1', 'b=2'] }).end('hello')
})
await new Promise<void>(done => server.listen(0, '127.0.0.1', done))
const { port } = server.address() as { port: number }
after(() => server.close())
const signal = () => AbortSignal.timeout(5000)

it('an address on this network: refused at the connection, whatever it was called when it was saved', async () => {
  for (const url of [`http://127.0.0.1:${port}/`, `http://[::1]:${port}/`, `http://localhost:${port}/`, `http://2130706433:${port}/`])
    await assert.rejects(outbound(url, { signal: signal() }), /isn't on the internet/, url)
  assert.equal(seen.length, 0)
  assert.deepEqual(await publicAddresses('10.1.2.3'), [])
  assert.deepEqual(await publicAddresses('9.9.9.9'), ['9.9.9.9'])
})

it('one an admin chose: reached, with its body; redirects are answers, not followed', async () => {
  const answer = await outbound(`http://localhost:${port}/`, { method: 'POST', body: 'žaba', signal: signal(), internal: true })
  assert.deepEqual([answer.status, answer.headers.get('x-a'), await answer.text()], [200, 'b', 'hello'])
  assert.equal(seen.at(-1)!.body, 'žaba')
  assert.equal((await outbound(`http://127.0.0.1:${port}/moved`, { signal: signal(), internal: true })).status, 302)
})

it('git: not on this network either, and a pinned address is where it goes', async t => {
  const root = mkdtempSync(join(tmpdir(), 'kova-out-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  await assert.rejects(cloneBare(`http://127.0.0.1:${port}/x.git`, join(root, 'a.git')), /isn't on the internet/)
  assert.ok(!seen.some(s => s.url?.startsWith('/x.git')))
  // An admin's: asked for (this server is no git server, so whatever comes of it).
  await cloneBare(`http://127.0.0.1:${port}/x.git`, join(root, 'a.git'), { internal: true }).catch(() => {})
  assert.ok(seen.some(s => s.url?.startsWith('/x.git')))
  // The pin as remoteEnv writes it: a made-up name leads to this server.
  const env = { ...process.env, GIT_CONFIG_COUNT: '1', GIT_CONFIG_KEY_0: 'http.curloptResolve', GIT_CONFIG_VALUE_0: `made-up.test:${port}:127.0.0.1` }
  await promisify(execFile)('git', ['ls-remote', `http://made-up.test:${port}/y.git`], { env, timeout: 5000 }).catch(() => {})
  assert.ok(seen.some(s => s.host === `made-up.test:${port}`))
})
