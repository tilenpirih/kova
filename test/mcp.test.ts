import assert from 'node:assert/strict'
import { it } from 'node:test'
import { mcpReply } from '../server/utils/mcp.ts'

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

  await mcpReply({ id: 3, method: 'tools/call', params: { name: 'create_issue', arguments: { owner: 'a b', repo: 'x', title: 'Hi', labels: [1] } } }, call)
  assert.deepEqual(calls.at(-1), { path: '/api/repos/a%20b/x/issues', method: 'POST', body: { title: 'Hi', labels: [1] } })
  const list = await mcpReply({ id: 4, method: 'tools/call', params: { name: 'list_issues', arguments: { owner: 'a', repo: 'x', state: 'all' } } }, call)
  assert.deepEqual(calls.at(-1), { path: '/api/repos/a/x/issues', query: { state: 'all' } })
  assert.equal((list?.result as any).content[0].text, '{"patch":"diff --git a/x b/x"}')
  const diff = await mcpReply({ id: 5, method: 'tools/call', params: { name: 'get_pull_diff', arguments: { owner: 'a', repo: 'x', number: 3 } } }, call)
  assert.equal((diff?.result as any).content[0].text, 'diff --git a/x b/x')

  const bad = await mcpReply({ id: 6, method: 'tools/call', params: { name: 'get_issue', arguments: { owner: 'a', repo: 'x', number: 'one' } } }, call)
  assert.equal((bad?.result as any).isError, true)
  const failed = await mcpReply({ id: 7, method: 'tools/call', params: { name: 'list_labels', arguments: { owner: 'a', repo: 'x' } } }, async () => {
    throw new Error('Repository not found')
  })
  assert.deepEqual(failed?.result, { content: [{ type: 'text', text: 'Repository not found' }], isError: true })
  assert.equal((await mcpReply({ id: 8, method: 'tools/call', params: { name: 'nope' } }, call))?.error?.code, -32602)
  assert.equal((await mcpReply({ id: 9, method: 'resources/list' }, call))?.error?.code, -32601)
})
