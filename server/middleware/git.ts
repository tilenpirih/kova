import type { H3Event } from 'h3'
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

// A snippet (server/utils/snippets.ts) clones the same way, read only: it's edited in the browser.
const SNIPPET_URL = /^\/snippets\/(\d+)(?:\.git)?\/(info\/refs|git-upload-pack|git-receive-pack)$/

export default defineEventHandler(async event => {
  const path = event.path.split('?')[0]!
  const snippet = SNIPPET_URL.exec(path)
  const match = GIT_URL.exec(path)
  if (!match && !snippet)
    return
  const action = (snippet ?? match)!.at(-1)!
  const advertise = action === 'info/refs'
  const service = advertise ? String(getQuery(event).service) : action
  if (service !== 'git-upload-pack' && service !== 'git-receive-pack')
    throw createError({ statusCode: 403, message: t('Only git\'s smart HTTP protocol is served') })
  if (event.method !== (advertise ? 'GET' : 'POST'))
    throw createError({ statusCode: 405 })
  const push = service === 'git-receive-pack'

  if (snippet) {
    const user = event.context.user ?? await basicAuthUser(event)
    const found = findSnippet(Number(snippet[1]), user)
    if (!found || push) {
      if (!user && !found) {
        setHeader(event, 'WWW-Authenticate', `Basic realm="${event.context.site.name.replace(/"/g, '')}"`)
        throw createError({ statusCode: 401, message: t('Sign in with your username and a password or access token') })
      }
      throw createError({ statusCode: found ? 403 : 404, statusMessage: found ? 'A snippet changes in the browser, not by push' : 'No such snippet' }) // i18n: for git, in the status line (ASCII only)
    }
    return serveGit(event, service, advertise, snippetDir(found.id), ['-c', 'uploadpack.allowFilter=true'], {})
  }
  const [, ownerName, repoName] = match as unknown as [string, string, string, string]

  // The repo, or its wiki (owner/name.wiki.git): same access, no branch protection or push events.
  const user = event.context.user ?? await basicAuthUser(event)
  const target = findGitRepo(ownerName, repoName) ?? (push && advertise ? await makeByPush(event, user, ownerName, repoName) : undefined)
  const repo = target?.repo
  // A CI job's token (actions/checkout): write access to the repo it runs for, while it runs; a fork's pull request's
  // only reads.
  const ci = !!repo && event.context.ciJob?.repoId === repo.id
  const access = ci ? (event.context.ciJob!.untrusted ? 'read' : 'write') : repo && accessTo(repo, user)
  if (!hasAccess(access, push ? 'write' : 'read')) {
    // No credentials yet: git asks for them (or its credential helper answers) and tries again.
    if (!user && !ci) {
      setHeader(event, 'WWW-Authenticate', `Basic realm="${event.context.site.name.replace(/"/g, '')}"`)
      throw createError({ statusCode: 401, message: t('Sign in with your username and a password or access token') })
    }
    throw createError({ statusCode: access ? 403 : 404, statusMessage: access ? 'You can\'t push to this repository' : 'Repository not found' }) // i18n: for git, in the status line (ASCII only)
  }

  // An old address (renamed or transferred): git follows a redirect of its first request, says "redirecting to …",
  // and sends the rest to the new one. Anything after that first request is served where it is.
  const moved = `${repo!.owner}/${repo!.name}`.toLowerCase() !== `${ownerName}/${repoName.replace(/\.wiki$/i, '')}`.toLowerCase()
  if (moved && advertise) {
    const query = event.path.slice(path.length)
    return sendRedirect(event, `/${repo!.owner}/${repo!.name}${target!.wiki ? '.wiki' : ''}.git/info/refs${query}`, 301)
  }
  if (target!.wiki && !await isRepo(target!.dir))
    throw createError({ statusCode: 404, message: t('This wiki has no pages yet: make the first one in the browser') })
  if (push && !target!.wiki && repo!.mirrorUrl)
    throw createError({ statusCode: 403, statusMessage: `A mirror of ${repo!.mirrorUrl}: push there` }) // i18n: for git, in the status line (ASCII only)

  const dir = target!.dir
  // Partial clones (--filter=blob:none) for big repos; a push goes through the branch protection hook.
  const hook = push && !target!.wiki ? receivePackHook(useRuntimeConfig().dataDir, repo!, access!, user) : undefined
  return serveGit(event, service, advertise, dir, hook?.args ?? ['-c', 'uploadpack.allowFilter=true'], hook?.env ?? {}, hook && !advertise
    ? code => code === 0 && afterPush(dir, repo!, user?.id ?? null, hook.pushed, { ci })
    : undefined)
})

/** Runs upload-pack or receive-pack on `dir` for this request, streaming both ways; `done` gets its exit code. */
function serveGit(event: H3Event, service: string, advertise: boolean, dir: string, options: string[], env: Record<string, string>, done?: (code: number | null) => void) {
  // Protocol v2 (git ≥ 2.18 asks for it) lets a fetch ask for only the refs it wants. receive-pack has no v2.
  const v2 = service === 'git-upload-pack' && /version=2/.test(getHeader(event, 'git-protocol') ?? '')
  const args = [...options, service.slice(4), '--stateless-rpc', ...(advertise ? ['--advertise-refs'] : []), dir]
  const out = new PassThrough()
  const child = spawn('git', args, { env: { ...gitEnv, ...env, ...(v2 && { GIT_PROTOCOL: 'version=2' }) } })
  // git done before it read everything (a refused push), or not started at all: `close` or the answer says so.
  child.stdin.on('error', () => {})
  child.on('error', error => out.destroy(error))
  child.stderr.on('data', (chunk: Buffer) => console.warn(`[git ${service}] ${dir}: ${chunk.toString().trim()}`))

  if (advertise) {
    child.stdin.end()
    if (!v2)
      out.write(`${pkt(`# service=${service}\n`)}0000`)
  }
  else {
    // Big requests come gzipped.
    const body = getHeader(event, 'content-encoding') === 'gzip' ? event.node.req.pipe(createGunzip().on('error', () => child.kill())) : event.node.req
    body.pipe(child.stdin)
  }
  child.stdout.pipe(out)
  // The client went away mid-clone (sendStreamed drops `out`): stop git, which would block on output no one reads.
  out.on('close', () => out.readableEnded || child.kill())
  if (done)
    child.on('close', done)
  setHeaders(event, { 'Content-Type': `application/x-${service}-${advertise ? 'advertisement' : 'result'}`, 'Cache-Control': 'no-cache' })
  return sendStreamed(event, out)
}
