import type { H3Event } from 'h3'
import { Buffer } from 'node:buffer'
import { randomBytes, randomUUID, timingSafeEqual } from 'node:crypto'
import { gunzipSync } from 'node:zlib'

// The runners' side of CI (server/utils/actions.ts): Gitea's runner protocol over Connect, unary calls with binary
// protobuf bodies (server/utils/runnerProtocol.ts). A runner registers once with the site's registration token, then
// authenticates each call with its UUID and token (x-runner-uuid, x-runner-token), asks for a job every few seconds,
// and reports its steps and log.

/** Connect's error: an HTTP status and a JSON body with a code the client knows. */
function fail(event: H3Event, status: number, code: string, message: string) {
  setResponseStatus(event, status)
  setResponseHeader(event, 'Content-Type', 'application/json')
  return JSON.stringify({ code, message })
}

function runnerFor(event: H3Event) {
  const uuid = getHeader(event, 'x-runner-uuid') ?? ''
  const token = getHeader(event, 'x-runner-token') ?? ''
  const runner = one<RunnerRow & { tokenHash: string }>('SELECT id, uuid, name, labels, version, token_hash AS tokenHash FROM action_runners WHERE uuid = ?', uuid)
  if (!runner || runner.tokenHash !== hashToken(token))
    return
  // Seen: written at most every half minute, though it asks every few seconds.
  run('UPDATE action_runners SET seen_at = ? WHERE id = ? AND (seen_at IS NULL OR seen_at < ?)', now(), runner.id, new Date(Date.now() - 30_000).toISOString().replace(/\.\d+Z$/, 'Z'))
  return runner
}

/** Calls anyone may make: registering has its own token, in the message. */
const OPEN = new Set(['ping.v1.PingService/Ping', 'runner.v1.RunnerService/Register'])
/** The most a message may be, unpacked: a second of a loud job's log, or a registration. */
const MAX_MESSAGE = 128 * 1024 * 1024

const runnerMessage = (r: RunnerRow, token = '') => ({ runner: { id: r.id, uuid: r.uuid, token, name: r.name, version: r.version, labels: JSON.parse(r.labels), status: 1 } })

export default defineEventHandler(async event => {
  const method = getRouterParam(event, 'rpc') ?? ''
  const rpc = RPC[method]
  if (!rpc)
    return fail(event, 404, 'unimplemented', `${method} isn't served here`)
  if (!getHeader(event, 'content-type')?.startsWith('application/proto'))
    return fail(event, 415, 'invalid_argument', 'Only binary protobuf (application/proto)')
  // Who it is before what they say: a stranger's few bytes of gzip could unpack to gigabytes.
  const known = OPEN.has(method) ? undefined : runnerFor(event)
  if (!known && !OPEN.has(method))
    return fail(event, 401, 'unauthenticated', 'Unknown runner: register it again')
  const max = known ? MAX_MESSAGE : MAX_STRANGER_BODY
  await limitBody(event, max)
  const raw = (await readRawBody(event, false)) ?? Buffer.alloc(0)
  let req: ReturnType<typeof decode>
  try {
    req = decode(rpc.request, getHeader(event, 'content-encoding') === 'gzip' ? gunzipSync(raw, { maxOutputLength: max }) : Buffer.from(raw))
  }
  catch {
    return fail(event, 400, 'invalid_argument', 'Not a message this call takes')
  }
  let res: Record<string, any> | undefined

  if (method === 'ping.v1.PingService/Ping') {
    res = { data: `Hello, ${req.data ?? ''}!` }
  }
  else if (method === 'runner.v1.RunnerService/Register') {
    const expected = Buffer.from(runnerRegistrationToken())
    const given = Buffer.from(String(req.token ?? ''))
    if (given.length !== expected.length || !timingSafeEqual(given, expected))
      return fail(event, 401, 'unauthenticated', 'Wrong registration token: Site administration → Runners has it')
    const token = randomBytes(20).toString('hex')
    const labels = req.labels.length ? req.labels : [...req.agentLabels, ...req.customLabels]
    const id = insert('INSERT INTO action_runners (uuid, token_hash, name, labels, version) VALUES (?, ?, ?, ?, ?)', randomUUID(), hashToken(token), String(req.name || 'runner').slice(0, 100), JSON.stringify(labels), String(req.version ?? ''))
    audit(event, 'runner.registered', { type: 'runner', id, name: String(req.name || 'runner').slice(0, 100) }, { labels })
    res = runnerMessage(one<RunnerRow>('SELECT id, uuid, name, labels, version FROM action_runners WHERE id = ?', id)!, token)
  }
  else if (known) {
    const runner = known
    if (method === 'runner.v1.RunnerService/Declare') {
      run('UPDATE action_runners SET version = ?, labels = ? WHERE id = ?', String(req.version ?? ''), JSON.stringify(req.labels), runner.id)
      res = runnerMessage({ ...runner, version: String(req.version ?? ''), labels: JSON.stringify(req.labels) })
    }
    else if (method === 'runner.v1.RunnerService/FetchTask') {
      // Asked every few seconds: the database is cheaper than keeping a version number in step with it.
      res = { task: claimJob(runner), tasksVersion: 0 }
    }
    else if (method === 'runner.v1.RunnerService/UpdateTask') {
      res = updateJob(runner, req.state ?? { steps: [], reportedSteps: [] }, req.outputs)
      if (!res)
        return fail(event, 404, 'not_found', 'No such task for this runner')
    }
    else if (method === 'runner.v1.RunnerService/UpdateLog') {
      const ack = await appendLog(runner, req.taskId ?? 0, req.index ?? 0, req.rows)
      if (ack === undefined)
        return fail(event, 404, 'not_found', 'No such task for this runner')
      res = { ackIndex: ack }
    }
  }
  setResponseHeader(event, 'Content-Type', 'application/proto')
  return encode(rpc.response, res ?? {})
})
