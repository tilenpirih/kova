import { Buffer } from 'node:buffer'
import { execFile, spawn } from 'node:child_process'
import { existsSync, mkdtempSync, rmSync } from 'node:fs'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import process from 'node:process'
import { promisify } from 'node:util'
import { decode, encode } from '../server/utils/protobuf.ts'
import { RESULT, RPC } from '../server/utils/runnerProtocol.ts'

// The built server (`pnpm build` first) on an empty data folder of its own, and what the tests do on it: people who
// sign up and ask the API, commits, a CI runner, git. `pnpm test:e2e` runs them.

const SERVER = process.env.KOVA_SERVER ?? new URL('../.output/server/cluster.mjs', import.meta.url).pathname
const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, ms))

function freePort() {
  return new Promise<number>((resolve, reject) => {
    const probe = createServer().on('error', reject).listen(0, '127.0.0.1', () => {
      const { port } = probe.address() as { port: number }
      probe.close(() => resolve(port))
    })
  })
}

/** What an answer that isn't a 2xx throws, for `assert.rejects(…, { status: 403 })`. */
export class Refused extends Error {
  status = 0
}

/** Asks until the answer is something: what a push or a review sets off happens a moment after it. */
export async function until<T>(ask: () => Promise<T>, what: string): Promise<NonNullable<T>> {
  for (let i = 0; i < 100; i++) {
    const got = await ask()
    if (got)
      return got
    await sleep(50)
  }
  throw new Error(`Never came: ${what}`)
}
/** Before looking that something did NOT happen: long enough for it to have. */
export const settled = () => sleep(400)

export type Ask = <T = any>(method: string, path: string, body?: unknown) => Promise<T>

export async function startSite(more: Record<string, string> = {}) {
  if (!existsSync(SERVER))
    throw new Error(`No build to test at ${SERVER}: pnpm build`)
  const [port, sshPort] = [await freePort(), await freePort()]
  const dir = mkdtempSync(join(tmpdir(), 'kova-e2e-'))
  const base = `http://127.0.0.1:${port}`
  const child = spawn(process.execPath, [SERVER], {
    env: { ...process.env, NITRO_PORT: String(port), NITRO_HOST: '127.0.0.1', NUXT_DATA_DIR: join(dir, 'data'), NUXT_PUBLIC_SSH_PORT: String(sshPort), NODE_ENV: 'production', ...more },
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  let log = ''
  for (const out of [child.stdout, child.stderr])
    out.on('data', (data: Buffer) => log += data)
  await until(async () => {
    if (child.exitCode !== null)
      throw new Error(`The server stopped:\n${log}`)
    return (await fetch(`${base}/api/health`).catch(() => undefined))?.ok
  }, 'the server')

  /** A request with someone's cookie, or their access token: its data, or `Refused`. */
  function asking(who: { cookie: string } | { authorization: string }): Ask {
    return async (method, path, body) => {
      const r = await fetch(base + path, { method, headers: { ...who, 'origin': base, 'content-type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) })
      const text = await r.text()
      const data = /^application\/json\b/.test(r.headers.get('content-type') ?? '') ? JSON.parse(text) : text
      if (!r.ok)
        throw Object.assign(new Refused(`${method} ${path}: ${r.status} ${data.message ?? text.slice(0, 200)}`), { status: r.status })
      return data
    }
  }

  return {
    base,
    sshPort,
    dir,
    /** Someone without an account. */
    anyone: asking({ cookie: '' }),
    /** Whoever made it, by an access token. */
    byToken: (token: string) => asking({ authorization: `Bearer ${token}` }),
    /** A new account, signed in. The first one is the site's admin. */
    async person(name: string) {
      const r = await fetch(`${base}/api/auth/register`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name, email: `${name}@example.com`, password: 'e2e-password' }) })
      if (!r.ok)
        throw new Error(`register ${name}: ${await r.text()}`)
      return asking({ cookie: r.headers.getSetCookie().map(c => c.split(';')[0]).join('; ') })
    },
    /** What the server wrote so far: a test that ends with an error in it looks here. */
    log: () => log,
    async stop() {
      const gone = new Promise(resolve => child.once('exit', resolve))
      child.kill()
      await gone
      rmSync(dir, { recursive: true, force: true })
    },
  }
}
export type Site = Awaited<ReturnType<typeof startSite>>

export interface Mail { to: string, subject: string, text: string, headers: Record<string, string> }

/** Quoted-printable, a body's (`=\r\n` breaks a line that isn't one) or a header's words; base64 where it says so. */
function decoded(text: string, encoding: string) {
  if (/^b(?:ase64)?$/i.test(encoding))
    return Buffer.from(text, 'base64').toString()
  return /^q/i.test(encoding)
    ? Buffer.from(text.replace(/=\r\n/g, '').replace(/=([0-9A-F]{2})/gi, (_, hex) => String.fromCharCode(Number.parseInt(hex, 16))), 'latin1').toString()
    : text
}

/** A stand-in for a mail server (`NUXT_SMTP_URL: mailbox.url`): what it was sent, as people would read it. */
export async function startMailbox() {
  const mails: Mail[] = []
  const server = createServer(socket => {
    let input = ''
    let inBody = false
    socket.on('error', () => {})
    const say = (line: string) => socket.write(`${line}\r\n`)
    say('220 mailbox ESMTP')
    socket.setEncoding('latin1').on('data', chunk => {
      input += chunk
      for (;;) {
        const end = input.indexOf(inBody ? '\r\n.\r\n' : '\r\n')
        if (end < 0)
          return
        const got = input.slice(0, end)
        input = input.slice(end + (inBody ? 5 : 2))
        if (inBody) {
          inBody = false
          mails.push(read(got.replace(/^\.\./gm, '.')))
          say('250 Kept')
        }
        else if (got === 'DATA') {
          inBody = true
          say('354 Go on')
        }
        else {
          say(got === 'QUIT' ? '221 Bye' : '250 Fine')
        }
      }
    })
  })
  function read(raw: string): Mail {
    const at = raw.indexOf('\r\n\r\n')
    const headers = Object.fromEntries(raw.slice(0, at).replace(/\r\n[ \t]+/g, ' ').split('\r\n').map(line => {
      const [, name = '', value = ''] = /^([^:]+): ?(.*)$/.exec(line) ?? []
      return [name.toLowerCase(), value.replace(/\?= =\?/g, '?==?').replace(/=\?utf-8\?([qb])\?(.*?)\?=/gi, (_, how, word) => decoded(word.replaceAll('_', how.toLowerCase() === 'q' ? ' ' : '_'), how))]
    }))
    return { to: headers.to!, subject: headers.subject!, headers, text: decoded(raw.slice(at + 4), headers['content-transfer-encoding'] ?? '').replaceAll('\r\n', '\n') }
  }
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve))
  return {
    url: `smtp://127.0.0.1:${(server.address() as { port: number }).port}`,
    mails,
    /** The next one to someone that isn't read yet. */
    async next(to: string, tries = 100): Promise<Mail> {
      for (let i = 0; i < tries; i++) {
        const at = mails.findIndex(m => m.to === to)
        if (at >= 0)
          return mails.splice(at, 1)[0]!
        await sleep(50)
      }
      throw new Error(`No email to ${to}; there are ${JSON.stringify(mails.map(m => `${m.to}: ${m.subject}`))}`)
    },
    stop: () => server.close(),
  }
}

export async function tip(who: Ask, repo: string, branch: string) {
  return (await who('GET', `/api/repos/${repo}/commits?ref=${encodeURIComponent(branch)}`)).commits[0].sha as string
}

/** Commits files to a branch of `owner/name`, made from another one where `from` is given. */
export async function commit(who: Ask, repo: string, branch: string, files: Record<string, string>, from = branch) {
  await who('POST', `/api/repos/${repo}/contents`, {
    branch: from,
    ...(from !== branch && { newBranch: branch }),
    parent: await tip(who, repo, from),
    message: `Change ${Object.keys(files).join(', ')}`,
    changes: Object.entries(files).map(([path, content]) => ({ path, content })),
  })
}

/** git, without this machine's own configuration; an error has its stderr. */
export async function git(args: string[], options: { cwd?: string, ssh?: string } = {}) {
  const env = {
    ...process.env,
    GIT_CONFIG_GLOBAL: '/dev/null',
    GIT_CONFIG_NOSYSTEM: '1',
    GIT_TERMINAL_PROMPT: '0',
    ...(options.ssh && { GIT_SSH_COMMAND: options.ssh }),
    ...Object.fromEntries(['AUTHOR', 'COMMITTER'].flatMap(who => [[`GIT_${who}_NAME`, 'Test'], [`GIT_${who}_EMAIL`, 'test@example.com']])),
  }
  return (await promisify(execFile)('git', args, { cwd: options.cwd, env, timeout: 30_000 })).stdout.trim()
}

export interface Task { id: string, secrets: Record<string, string>, vars: Record<string, string>, runtime: string }
type Call = <T>(method: 'Register' | 'FetchTask' | 'UpdateTask', body: object) => Promise<T>

/** A stand-in for act_runner, in its own protocol: it takes jobs with its label and says how they ended. */
export async function startRunner(site: Site, admin: Ask, label = 'e2e') {
  // A task's context is a Struct, which Kova only writes: not read here.
  const task = RPC['runner.v1.RunnerService/FetchTask']!.response.find(f => f.name === 'task')!
  task.kind = (task.kind as { kind: unknown }[]).filter(f => f.kind !== 'struct') as typeof task.kind
  let auth = {}
  const call: Call = async (method, body) => {
    const { request, response } = RPC[`runner.v1.RunnerService/${method}`]!
    const r = await fetch(`${site.base}/api/actions/runner.v1.RunnerService/${method}`, { method: 'POST', headers: { 'content-type': 'application/proto', ...auth }, body: encode(request, body as Record<string, unknown>) })
    if (!r.ok)
      throw new Error(`${method}: ${r.status}`)
    const bytes = Buffer.from(await r.arrayBuffer())
    const answer = decode(response, bytes) as any
    // The token for its artifacts is in the context: the one JWT in there.
    if (answer.task)
      answer.task.runtime = /eyJ[\w-]+\.[\w-]+\.[\w-]+/.exec(bytes.toString('latin1'))?.[0]
    return answer
  }
  const { token } = await admin('GET', '/api/admin/runners')
  const { runner } = await call<{ runner: { uuid: string, token: string } }>('Register', { name: 'e2e', token, labels: [label], version: 'v0.6.1' })
  auth = { 'x-runner-uuid': runner.uuid, 'x-runner-token': runner.token }
  const next = async () => (await call<{ task?: Task }>('FetchTask', { tasksVersion: 0 })).task
  return {
    /** The next job, once there is one. */
    take: () => until(async () => {
      const got = await next()
      return got?.id && got.id !== '0' ? got : undefined
    }, 'a job for the runner'),
    /** Whether nothing waits for a runner. */
    async idle() {
      await settled()
      return !(await next())?.id
    },
    finish: (task: Task, result: keyof typeof RESULT = 'success') => call('UpdateTask', { state: { id: task.id, result: RESULT[result], startedAt: new Date().toISOString(), stoppedAt: new Date().toISOString(), steps: [] } }),
  }
}
