import type { Readable } from 'node:stream'
import type { Remote } from './git.ts'
import type { LfsObject } from './lfs.ts'
import { Buffer } from 'node:buffer'
import { createReadStream } from 'node:fs'
import { mkdir } from 'node:fs/promises'
import { join } from 'node:path'
import { hasLfsObject, lfsObjectPath, lfsPointers, saveLfsObject } from './lfs.ts'
import { isPublicHost, outbound } from './outbound.ts'

// Git LFS files from another server and to one: git brings an import or a pull mirror the pointers only, and a push
// mirror gets no more. The batch API and its "basic" transfers, as git-lfs asks for them. No Nitro auto-imports in this
// file: test/lfs.test.ts runs it with plain node.

const LFS_JSON = 'application/vnd.git-lfs+json'

interface Action { href: string, header?: Record<string, unknown> }
interface Answer { oid: string, actions?: { download?: Action, upload?: Action, verify?: Action }, error?: { code?: number, message?: string } }

/** Another server's batch API, for the repository at `url`. */
async function lfsServer(url: string, { auth, internal = false, timeout = 600_000 }: Remote) {
  const source = new URL(`${url.replace(/\/+$/, '').replace(/\.git$/, '')}.git/info/lfs/objects/batch`)
  const signal = AbortSignal.timeout(timeout)
  const login = auth && { authorization: `Basic ${Buffer.from(`${auth.username}:${auth.password}`).toString('base64')}` } // i18n: a header
  return {
    signal,
    // Its files may be on another server: on this network only if the source is, whoever asked.
    inside: internal && !await isPublicHost(source.hostname),
    /** What a transfer is sent with: what the answer said to, and the login if it's the same server. */
    headers(at: URL, header: Record<string, unknown> = {}) {
      const headers = new Headers(at.origin === source.origin ? login : undefined)
      for (const [name, value] of Object.entries(header)) {
        if (!/^(?:host|content-length|transfer-encoding|connection)$/i.test(name))
          headers.set(name, String(value))
      }
      return headers
    },
    /** Asks about these objects, a hundred at a time, and does `each` of the answers, four at a time. */
    async batch(operation: 'download' | 'upload', objects: LfsObject[], each: (object: LfsObject, answer?: Answer) => unknown) {
      for (let i = 0; i < objects.length; i += 100) {
        const some = new Map(objects.slice(i, i + 100).map(o => [o.oid, o]))
        const r = await outbound(source, {
          method: 'POST',
          headers: { 'accept': LFS_JSON, 'content-type': LFS_JSON, ...login },
          body: JSON.stringify({ operation, transfers: ['basic'], hash_algo: 'sha256', objects: [...some.values()] }),
          signal,
          internal,
        })
        if (!r.ok) {
          await r.body?.cancel()
          throw new Error(t('Git LFS: the server answered {status}', { status: r.status }))
        }
        const { objects: answers = [] } = await r.json() as { objects?: Answer[] }
        await Promise.all(Array.from({ length: 4 }, async () => {
          for (let answer = answers.pop(); answer; answer = answers.pop()) {
            const object = some.get(answer.oid)
            // Asked for, and once.
            if (object && some.delete(answer.oid))
              await each(object, answer)
          }
        }))
        for (const object of some.values())
          await each(object)
      }
    },
  }
}

/**
 * Brings the files these pointers stand for from the repository at `url`, those not here yet; how many the source
 * doesn't have either (an old one, deleted there). Throws when it answers wrongly or some didn't come: the others stay.
 */
export async function fetchLfs(dir: string, url: string, objects: LfsObject[], remote: Remote = {}) {
  const here = await Promise.all(objects.map(o => hasLfsObject(dir, o)))
  const wanted = objects.filter((_, i) => !here[i])
  if (!wanted.length)
    return 0
  const server = await lfsServer(url, remote)
  let missing = 0
  const failed: string[] = []

  async function download(o: LfsObject, { href, header }: Action) {
    let at = new URL(href)
    const headers = server.headers(at, header)
    // GitLab's sends on to where it stores them. A login is for the server it was given for.
    for (let hop = 0; hop < 5; hop++) {
      if (!/^https?:$/.test(at.protocol))
        break
      const r = await outbound(at, { headers: Object.fromEntries(headers), signal: server.signal, internal: server.inside })
      const next = r.status >= 300 && r.status < 400 ? r.headers.get('location') : null
      if (!next) {
        if (!r.ok || !r.body) {
          await r.body?.cancel()
          throw new Error(`HTTP ${r.status}`)
        }
        if (!await saveLfsObject(dir, o.oid, r.body, o.size))
          throw new Error(t('{oid} isn\'t what its name says', { oid: o.oid.slice(0, 12) }))
        return
      }
      await r.body?.cancel()
      const to = new URL(next, at)
      if (to.origin !== at.origin)
        [...headers.keys()].forEach(name => headers.delete(name))
      at = to
    }
    throw new Error(t('No usable address'))
  }

  await server.batch('download', wanted, async (object, answer) => {
    if (answer?.actions?.download)
      await download(object, answer.actions.download).catch(error => failed.push((error as Error).message))
    else
      missing++
  })
  if (failed.length)
    throw new Error(t('{count} Git LFS file didn\'t come: {error} | {count} Git LFS files didn\'t come: {error}', { count: failed.length, error: failed[0]! }, failed.length))
  return missing
}

/**
 * Sends the files these pointers stand for, those that are here, to the repository at `url`: the ones it says it
 * doesn't have. Throws when it answers wrongly or some didn't go.
 */
export async function sendLfs(dir: string, url: string, objects: LfsObject[], remote: Remote = {}) {
  const here = await Promise.all(objects.map(o => hasLfsObject(dir, o)))
  const mine = objects.filter((_, i) => here[i])
  if (!mine.length)
    return
  const server = await lfsServer(url, remote)
  const failed: string[] = []

  async function send({ href, header }: Action, method: 'PUT' | 'POST', type: string, length: number, body: string | Readable) {
    const at = new URL(href)
    if (!/^https?:$/.test(at.protocol))
      throw new Error(t('No usable address'))
    const headers = server.headers(at, header)
    if (!headers.has('content-type'))
      headers.set('content-type', type)
    // S3 and its like take no chunks: the length is always said.
    headers.set('content-length', String(length))
    const r = await outbound(at, { method, headers: Object.fromEntries(headers), body, signal: server.signal, internal: server.inside })
    await r.body?.cancel()
    if (!r.ok)
      throw new Error(`HTTP ${r.status}`)
  }

  await server.batch('upload', mine, async (o, answer) => {
    try {
      if (answer?.error)
        throw new Error(answer.error.message || `HTTP ${answer.error.code}`)
      // No address to send it to: it's there already.
      if (!answer?.actions?.upload)
        return
      const file = createReadStream(lfsObjectPath(dir, o.oid))
      // A server that refuses it hangs up in the middle: the file closes either way.
      await send(answer.actions.upload, 'PUT', 'application/octet-stream', o.size, file).finally(() => file.destroy())
      if (answer.actions.verify) {
        const body = JSON.stringify({ oid: o.oid, size: o.size })
        await send(answer.actions.verify, 'POST', LFS_JSON, body.length, body)
      }
    }
    catch (error) {
      failed.push((error as Error).message)
    }
  })
  if (failed.length)
    throw new Error(t('{count} Git LFS file wasn\'t sent: {error} | {count} Git LFS files weren\'t sent: {error}', { count: failed.length, error: failed[0]! }, failed.length))
}

export const lfsGone = (count: number) => t('{count} Git LFS file isn\'t on the server it came from | {count} Git LFS files aren\'t on the server they came from', count)

/**
 * A copy's Git LFS files, as fetchLfs brings them: all that its refs lead to, or of what the refs `moved` to and didn't
 * have `before`. A repo that was looked through once has the folder.
 */
export async function copyLfs(dir: string, url: string, remote: Remote, since?: { moved: string[], before: string[] }) {
  const objects = since ? await lfsPointers(dir, ['--stdin'], [...since.moved, ...since.before.map(sha => `^${sha}`)].join('\n')) : await lfsPointers(dir, ['--all'])
  const missing = await fetchLfs(dir, url, objects, remote)
  await mkdir(join(dir, 'lfs')).catch(() => {})
  return missing
}

/**
 * The Git LFS files of a push mirror's branches and tags, ahead of the push (GitHub refuses pointers to files it doesn't
 * have): all of them, or of what its refs, `known`, don't lead to yet.
 */
export async function sendCopyLfs(dir: string, url: string, remote: Remote, known: string[] = []) {
  await sendLfs(dir, url, await lfsPointers(dir, ['--ignore-missing', '--branches', '--tags', '--stdin'], known.map(sha => `^${sha}`).join('\n')), remote)
}
