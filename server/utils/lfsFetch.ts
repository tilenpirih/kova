import type { Remote } from './git.ts'
import type { LfsObject } from './lfs.ts'
import { Buffer } from 'node:buffer'
import { mkdir } from 'node:fs/promises'
import { join } from 'node:path'
import { hasLfsObject, lfsPointers, saveLfsObject } from './lfs.ts'
import { isPublicHost, outbound } from './outbound.ts'

// Git LFS files from another server: git brings an import or a pull mirror the pointers only. The batch API and its
// "basic" transfers, as git-lfs asks for them. No Nitro auto-imports in this file: test/lfs.test.ts runs it with plain
// node.

const LFS_JSON = 'application/vnd.git-lfs+json'

interface Answer { oid: string, actions?: { download?: { href: string, header?: Record<string, unknown> } }, error?: { code?: number, message?: string } }

/**
 * Brings the files these pointers stand for from the repository at `url`, those not here yet; how many the source
 * doesn't have either (an old one, deleted there). Throws when it answers wrongly or some didn't come: the others stay.
 */
export async function fetchLfs(dir: string, url: string, objects: LfsObject[], { auth, internal = false, timeout = 600_000 }: Remote = {}) {
  const here = await Promise.all(objects.map(o => hasLfsObject(dir, o)))
  const wanted = objects.filter((_, i) => !here[i])
  if (!wanted.length)
    return 0
  const source = new URL(`${url.replace(/\/+$/, '').replace(/\.git$/, '')}.git/info/lfs/objects/batch`)
  const signal = AbortSignal.timeout(timeout)
  const login = auth && { authorization: `Basic ${Buffer.from(`${auth.username}:${auth.password}`).toString('base64')}` } // i18n: a header
  // Its files may be on another server: on this network only if the source is, whoever asked.
  const inside = internal && !await isPublicHost(source.hostname)
  let missing = 0
  const failed: string[] = []

  async function download(o: LfsObject, { href, header = {} }: { href: string, header?: Record<string, unknown> }) {
    let at = new URL(href)
    const headers = new Headers(at.origin === source.origin ? login : undefined)
    for (const [name, value] of Object.entries(header)) {
      if (!/^(?:host|content-length|transfer-encoding|connection)$/i.test(name))
        headers.set(name, String(value))
    }
    // GitLab's sends on to where it stores them. A login is for the server it was given for.
    for (let hop = 0; hop < 5; hop++) {
      if (!/^https?:$/.test(at.protocol))
        break
      const r = await outbound(at, { headers: Object.fromEntries(headers), signal, internal: inside })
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

  for (let i = 0; i < wanted.length; i += 100) {
    const some = new Map(wanted.slice(i, i + 100).map(o => [o.oid, o]))
    const r = await outbound(source, {
      method: 'POST',
      headers: { 'accept': LFS_JSON, 'content-type': LFS_JSON, ...login },
      body: JSON.stringify({ operation: 'download', transfers: ['basic'], hash_algo: 'sha256', objects: [...some.values()] }),
      signal,
      internal,
    })
    if (!r.ok) {
      await r.body?.cancel()
      throw new Error(t('Git LFS: the server answered {status}', { status: r.status }))
    }
    const { objects: answers = [] } = await r.json() as { objects?: Answer[] }
    // Four at a time, as many as fit the time.
    await Promise.all(Array.from({ length: 4 }, async () => {
      for (let answer = answers.pop(); answer; answer = answers.pop()) {
        const object = some.get(answer.oid)
        // Asked for, and once.
        if (!object || !some.delete(answer.oid))
          continue
        if (answer.actions?.download)
          await download(object, answer.actions.download).catch(error => failed.push((error as Error).message))
        else
          missing++
      }
    }))
    missing += some.size
  }
  if (failed.length)
    throw new Error(t('{count} Git LFS file didn\'t come: {error} | {count} Git LFS files didn\'t come: {error}', { count: failed.length, error: failed[0]! }, failed.length))
  return missing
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
