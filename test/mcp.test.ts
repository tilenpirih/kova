import assert from 'node:assert/strict'
import { it } from 'node:test'
import { MCP_TOOLS, mcpReply } from '../server/utils/mcp.ts'

it('mcp: negotiates a version, lists tools, maps calls to the API and reports errors to the model', async () => {
  const calls: unknown[] = []
  const call = async (request: unknown) => {
    calls.push(request)
    return { patch: 'diff --git a/x b/x', html: '<p>dropped</p>' }
  }
  const init = await mcpReply({ id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18' } }, call)
  assert.equal(init?.result?.protocolVersion, '2025-06-18')
  assert.equal((await mcpReply({ id: 1, method: 'initialize', params: { protocolVersion: '2024-11-05' } }, call))?.result?.protocolVersion, '2025-11-25')
  assert.equal(await mcpReply({ method: 'notifications/initialized' }, call), undefined)

  const { tools } = (await mcpReply({ id: 2, method: 'tools/list' }, call))!.result as { tools: { name: string, inputSchema: any }[] }
  const create = tools.find(t => t.name === 'create_issue')!
  assert.deepEqual(create.inputSchema.required, ['owner', 'repo', 'title'])
  // Every tool that sends something but a GET says so, and a token that only reads isn't offered it.
  for (const t of Object.values(MCP_TOOLS))
    assert.equal(/method: '/.test(String(t.request)), t.changes, t.description)
  const { tools: reading } = (await mcpReply({ id: 2, method: 'tools/list' }, call, { readOnly: true }))!.result as { tools: { name: string }[] }
  assert.ok(reading.some(t => t.name === 'get_issue') && !reading.some(t => t.name === 'create_issue'))

  await mcpReply({ id: 3, method: 'tools/call', params: { name: 'create_issue', arguments: { owner: 'a b', repo: 'x', title: 'Hi', labels: [1] } } }, call)
  assert.deepEqual(calls.at(-1), { path: '/api/repos/a%20b/x/issues', method: 'POST', body: { title: 'Hi', labels: [1] } })
  const list = await mcpReply({ id: 4, method: 'tools/call', params: { name: 'list_issues', arguments: { owner: 'a', repo: 'x', state: 'all' } } }, call)
  assert.deepEqual(calls.at(-1), { path: '/api/repos/a/x/issues', query: { state: 'all' } })
  assert.equal((list?.result as any).content[0].text, '{"patch":"diff --git a/x b/x"}')
  const diff = await mcpReply({ id: 5, method: 'tools/call', params: { name: 'get_pull_diff', arguments: { owner: 'a', repo: 'x', number: 3 } } }, call)
  assert.equal((diff?.result as any).content[0].text, 'diff --git a/x b/x')

  // Results a model reads: a file with its line numbers, cut with a note; a folder's files; the end of a log.
  const say = async (name: string, args: object, data: unknown) => ((await mcpReply({ id: 1, method: 'tools/call', params: { name, arguments: { owner: 'a', repo: 'x', ...args } } }, async request => {
    calls.push(request)
    return data
  }))?.result as any).content[0].text
  const file = { type: 'blob', blob: { content: 'one\ntwo\nthree\n', binary: false, size: 14 } }
  assert.equal(await say('read_file', { path: '/a.txt' }, file), '1\tone\n2\ttwo\n3\tthree')
  assert.deepEqual(calls.at(-1), { path: '/api/repos/a/x/view', query: { ref: '', path: 'a.txt' } })
  assert.equal(await say('read_file', { path: 'a.txt', from: 2, to: 2 }, file), '2\ttwo\n[lines 2–2 of 3]')
  assert.equal(await say('read_file', { path: 'a.png' }, { type: 'blob', blob: { content: null, binary: true, size: 9 } }), 'Not shown: a binary file (9 bytes)')
  assert.equal(await say('list_files', { path: 'src/' }, ['README.md', 'src/a.ts', 'srcs/b.ts']), 'src/a.ts')
  assert.equal(await say('get_ci_log', { job: 1, count: 2 }, { lines: [{ text: 'a' }, { text: 'b' }, { text: 'c' }] }), '2\tb\n3\tc\n[lines 2–3 of 3]')

  const bad = await mcpReply({ id: 6, method: 'tools/call', params: { name: 'get_issue', arguments: { owner: 'a', repo: 'x', number: 'one' } } }, call)
  assert.equal((bad?.result as any).isError, true)
  const failed = await mcpReply({ id: 7, method: 'tools/call', params: { name: 'list_labels', arguments: { owner: 'a', repo: 'x' } } }, async () => {
    throw new Error('Repository not found')
  })
  assert.deepEqual(failed?.result, { content: [{ type: 'text', text: 'Repository not found' }], isError: true })
  assert.equal((await mcpReply({ id: 8, method: 'tools/call', params: { name: 'nope' } }, call))?.error?.code, -32602)
  assert.equal((await mcpReply({ id: 9, method: 'resources/list' }, call))?.error?.code, -32601)
})
