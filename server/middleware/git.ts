import type { Buffer } from 'node:buffer'
import { spawn } from 'node:child_process'
import { PassThrough } from 'node:stream'
import { createGunzip } from 'node:zlib'

// git's smart HTTP protocol: clone, fetch and push at /<owner>/<repo>(.git)/…, the same URL as the repo's page. The
// owner may be a subgroup (acme/platform): everything before the repo.
// git upload-pack / receive-pack do the work; this streams the request to them and their answer back, so nothing
// the size of a repository is ever held in memory.
const GIT_URL = /^\/([\w-][\w.-]*(?:\/[\w-][\w.-]*)*)\/([\w-][\w.-]*?)(?:\.git)?\/(info\/refs|git-upload-pack|git-receive-pack)$/

/** A pkt-line: four hex digits of length, then the line. */
const pkt = (line: string) => `${(line.length + 4).toString(16).padStart(4, '0')}${line}`

export default defineEventHandler(async event => {
  const match = GIT_URL.exec(event.path.split('?')[0]!)
  if (!match)
    return
  const [, ownerName, repoName, action] = match as unknown as [string, string, string, string]
  const advertise = action === 'info/refs'
  const service = advertise ? String(getQuery(event).service) : action
  if (service !== 'git-upload-pack' && service !== 'git-receive-pack')
    throw createError({ statusCode: 403, statusMessage: 'Only git\'s smart HTTP protocol is served' })
  if (event.method !== (advertise ? 'GET' : 'POST'))
    throw createError({ statusCode: 405 })
  const push = service === 'git-receive-pack'

  // The repo, or its wiki (owner/name.wiki.git): same access, no branch protection or push events.
  const target = findGitRepo(ownerName, repoName)
  const repo = target?.repo
  const user = event.context.user ?? await basicAuthUser(event)
  // A CI job's token (actions/checkout): write access to the repo it runs for, while it runs.
  const ci = !!repo && event.context.ciJob?.repoId === repo.id
  const access = ci ? 'write' : repo && accessTo(repo, user)
  if (!hasAccess(access, push ? 'write' : 'read')) {
    // No credentials yet: git asks for them (or its credential helper answers) and tries again.
    if (!user) {
      setHeader(event, 'WWW-Authenticate', `Basic realm="${event.context.site.name.replace(/"/g, '')}"`)
      throw createError({ statusCode: 401, statusMessage: 'Sign in with your username and a password or access token' })
    }
    throw createError({ statusCode: access ? 403 : 404, statusMessage: access ? 'You can\'t push to this repository' : 'Repository not found' })
  }

  if (target!.wiki && !await isRepo(target!.dir))
    throw createError({ statusCode: 404, statusMessage: 'This wiki has no pages yet: make the first one in the browser' })
  if (push && !target!.wiki && repo!.mirrorUrl)
    throw createError({ statusCode: 403, statusMessage: `A mirror of ${repo!.mirrorUrl}: push there` })

  // Protocol v2 (git ≥ 2.18 asks for it) lets a fetch ask for only the refs it wants. receive-pack has no v2.
  const v2 = !push && /version=2/.test(getHeader(event, 'git-protocol') ?? '')
  const dir = target!.dir
  // Partial clones (--filter=blob:none) for big repos; a push goes through the branch protection hook.
  const hook = push && !target!.wiki ? receivePackHook(useRuntimeConfig(event).dataDir, repo!.id, access!) : undefined
  const args = [...(hook?.args ?? ['-c', 'uploadpack.allowFilter=true']), service.slice(4), '--stateless-rpc', ...(advertise ? ['--advertise-refs'] : []), dir]
  const child = spawn('git', args, { env: { ...gitEnv, ...hook?.env, ...(v2 && { GIT_PROTOCOL: 'version=2' }) } })
  child.stderr.on('data', (chunk: Buffer) => console.warn(`[git ${service}] ${repo!.owner}/${repo!.name}: ${chunk.toString().trim()}`))

  const out = new PassThrough()
  if (advertise) {
    child.stdin.end()
    if (!v2)
      out.write(`${pkt(`# service=${service}\n`)}0000`)
  }
  else {
    // Big requests come gzipped.
    const body = getHeader(event, 'content-encoding') === 'gzip' ? event.node.req.pipe(createGunzip()) : event.node.req
    body.pipe(child.stdin)
  }
  child.stdout.pipe(out)
  if (hook && !advertise) {
    child.on('close', code => {
      if (code === 0)
        afterPush(dir, repo!, user?.id ?? null, hook.pushed, { ci })
    })
  }
  setHeaders(event, { 'Content-Type': `application/x-${service}-${advertise ? 'advertisement' : 'result'}`, 'Cache-Control': 'no-cache' })
  return sendStream(event, out)
})
