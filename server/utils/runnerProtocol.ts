import type { Schema } from './protobuf.ts'

// The messages of Gitea's runner protocol (code.gitea.io/actions-proto-def, runner.v1 and ping.v1), which act_runner
// and Forgejo's runner speak over Connect: POST /api/actions/<package>.<Service>/<Method> with a binary protobuf body.
// No Nitro auto-imports in this file: test/protobuf.test.ts runs it with plain node.

export const RESULT = { unspecified: 0, success: 1, failure: 2, cancelled: 3, skipped: 4 } as const
export const RESULT_NAME = ['', 'success', 'failure', 'cancelled', 'skipped'] as const

const RUNNER: Schema = [
  { n: 1, name: 'id', kind: 'int64' },
  { n: 2, name: 'uuid', kind: 'string' },
  { n: 3, name: 'token', kind: 'string' },
  { n: 4, name: 'name', kind: 'string' },
  { n: 5, name: 'status', kind: 'int64' },
  { n: 8, name: 'version', kind: 'string' },
  { n: 9, name: 'labels', kind: 'string', repeated: true },
  { n: 10, name: 'ephemeral', kind: 'bool' },
]
const STEP_STATE: Schema = [
  { n: 1, name: 'id', kind: 'int64' },
  { n: 2, name: 'result', kind: 'int64' },
  { n: 3, name: 'startedAt', kind: 'timestamp' },
  { n: 4, name: 'stoppedAt', kind: 'timestamp' },
  { n: 5, name: 'logIndex', kind: 'int64' },
  { n: 6, name: 'logLength', kind: 'int64' },
  { n: 7, name: 'name', kind: 'string' },
  { n: 8, name: 'stage', kind: 'int64' },
  { n: 9, name: 'number', kind: 'int64' },
]
const TASK_STATE: Schema = [
  { n: 1, name: 'id', kind: 'int64' },
  { n: 2, name: 'result', kind: 'int64' },
  { n: 3, name: 'startedAt', kind: 'timestamp' },
  { n: 4, name: 'stoppedAt', kind: 'timestamp' },
  { n: 5, name: 'steps', kind: STEP_STATE, repeated: true },
  { n: 6, name: 'reportedSteps', kind: STEP_STATE, repeated: true },
]
const TASK: Schema = [
  { n: 1, name: 'id', kind: 'int64' },
  { n: 2, name: 'workflowPayload', kind: 'bytes' },
  { n: 3, name: 'context', kind: 'struct' },
  { n: 4, name: 'secrets', kind: { map: 'string' } },
  { n: 6, name: 'needs', kind: { map: [{ n: 1, name: 'outputs', kind: { map: 'string' } }, { n: 2, name: 'result', kind: 'int64' }] } },
  { n: 7, name: 'vars', kind: { map: 'string' } },
]
const LOG_ROW: Schema = [{ n: 1, name: 'time', kind: 'timestamp' }, { n: 2, name: 'content', kind: 'string' }]

/** Each method's request and response. */
export const RPC: Record<string, { request: Schema, response: Schema }> = {
  'ping.v1.PingService/Ping': {
    request: [{ n: 1, name: 'data', kind: 'string' }],
    response: [{ n: 1, name: 'data', kind: 'string' }],
  },
  'runner.v1.RunnerService/Register': {
    request: [
      { n: 1, name: 'name', kind: 'string' },
      { n: 2, name: 'token', kind: 'string' },
      { n: 3, name: 'agentLabels', kind: 'string', repeated: true },
      { n: 4, name: 'customLabels', kind: 'string', repeated: true },
      { n: 5, name: 'version', kind: 'string' },
      { n: 6, name: 'labels', kind: 'string', repeated: true },
      { n: 7, name: 'ephemeral', kind: 'bool' },
    ],
    response: [{ n: 1, name: 'runner', kind: RUNNER }],
  },
  'runner.v1.RunnerService/Declare': {
    request: [{ n: 1, name: 'version', kind: 'string' }, { n: 2, name: 'labels', kind: 'string', repeated: true }],
    response: [{ n: 1, name: 'runner', kind: RUNNER }],
  },
  'runner.v1.RunnerService/FetchTask': {
    request: [{ n: 1, name: 'tasksVersion', kind: 'int64' }],
    response: [{ n: 1, name: 'task', kind: TASK }, { n: 2, name: 'tasksVersion', kind: 'int64' }],
  },
  'runner.v1.RunnerService/UpdateTask': {
    request: [{ n: 1, name: 'state', kind: TASK_STATE }, { n: 2, name: 'outputs', kind: { map: 'string' } }],
    response: [{ n: 1, name: 'state', kind: TASK_STATE }, { n: 2, name: 'sentOutputs', kind: 'string', repeated: true }],
  },
  'runner.v1.RunnerService/UpdateLog': {
    request: [
      { n: 1, name: 'taskId', kind: 'int64' },
      { n: 2, name: 'index', kind: 'int64' },
      { n: 3, name: 'rows', kind: LOG_ROW, repeated: true },
      { n: 4, name: 'noMore', kind: 'bool' },
    ],
    response: [{ n: 1, name: 'ackIndex', kind: 'int64' }],
  },
}
