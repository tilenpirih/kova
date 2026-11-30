import assert from 'node:assert/strict'
import { Buffer } from 'node:buffer'
import { it } from 'node:test'
import { decode, encode } from '../server/utils/protobuf.ts'
import { RPC } from '../server/utils/runnerProtocol.ts'

it('protobuf: known bytes, and what goes in comes out', () => {
  // FetchTaskRequest { tasks_version: 300 }: field 1, varint 300 = ac 02.
  const fetch = RPC['runner.v1.RunnerService/FetchTask']!
  assert.equal(encode(fetch.request, { tasksVersion: 300 }).toString('hex'), '08ac02')
  assert.deepEqual(decode(fetch.request, Buffer.from('08ac02', 'hex')), { tasksVersion: 300 })
  // Defaults aren't written; unknown fields are skipped.
  assert.equal(encode(fetch.request, { tasksVersion: 0 }).length, 0)
  assert.deepEqual(decode(fetch.request, Buffer.from('08051a0378797a', 'hex')), { tasksVersion: 5 })

  const update = RPC['runner.v1.RunnerService/UpdateTask']!
  const state = { id: 2 ** 40, result: 2, startedAt: '2026-11-30T10:00:00.123Z', steps: [{ id: 0, result: 1, logIndex: 0, logLength: 12, name: 'Run tests' }] }
  const back = decode(update.request, encode(update.request, { state, outputs: { a: 'b' } }))
  assert.deepEqual(back.outputs, { a: 'b' })
  assert.equal(back.state.id, 2 ** 40)
  assert.equal(back.state.startedAt, state.startedAt)
  // Zeros aren't sent (proto3), so they come back missing: readers default them.
  assert.deepEqual(back.state.steps[0], { result: 1, logLength: 12, name: 'Run tests' })

  const log = RPC['runner.v1.RunnerService/UpdateLog']!
  const rows = decode(log.request, encode(log.request, { taskId: 7, index: 3, rows: [{ time: '2026-11-30T10:00:00.000Z', content: 'hé' }, { content: '' }], noMore: true }))
  assert.deepEqual(rows, { taskId: 7, index: 3, rows: [{ time: '2026-11-30T10:00:00.000Z', content: 'hé' }, {}], noMore: true })
})

it('protobuf: a task with a Struct context and maps encodes', () => {
  const fetch = RPC['runner.v1.RunnerService/FetchTask']!
  const bytes = encode(fetch.response, { task: { id: 1, workflowPayload: Buffer.from('on: push'), context: { event: { ref: 'x', n: 1.5, ok: true, none: null, list: [1, 'a'] }, sha: '' }, secrets: { T: 's' }, needs: { build: { outputs: {}, result: 1 } } }, tasksVersion: 1 })
  // Field 1 (task) is first and length-delimited; the tail is tasks_version = 1.
  assert.equal(bytes[0], 0x0A)
  assert.equal(bytes.subarray(-2).toString('hex'), '1001')
  assert.ok(bytes.includes(Buffer.from('on: push')))
})
