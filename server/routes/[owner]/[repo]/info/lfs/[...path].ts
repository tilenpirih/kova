import type { H3Event } from 'h3'
import { createReadStream } from 'node:fs'
import { stat } from 'node:fs/promises'
import { z } from 'zod'

// Git LFS's HTTP API at <repo>.git/info/lfs (what git-lfs derives from the clone URL): the batch call, then each
// object PUT or GET with the "basic" transfer. Same access as git: read to download, write to upload. No file locking
// (git-lfs says so on push). server/utils/lfs.ts has the storage.

const LFS_JSON = 'application/vnd.git-lfs+json'
const batchBody = z.object({
  operation: z.enum(['download', 'upload']),
  objects: z.array(z.object({ oid: z.string(), size: z.number().int().nonnegative() })).max(10_000),
})

function fail(event: H3Event, statusCode: number, message: string): never {
  // git-lfs asks the credential helper on a 401 that names a scheme, then tries again.
  if (statusCode === 401)
    setResponseHeader(event, 'LFS-Authenticate', `Basic realm="${event.context.site.name.replace(/"/g, '')}"`)
  throw createError({ statusCode, statusMessage: message })
}

export default defineEventHandler(async event => {
  const repo = findRepoOrMoved(getRouterParam(event, 'owner', { decode: true }) ?? '', (getRouterParam(event, 'repo') ?? '').replace(/\.git$/, ''))
  const path = getRouterParam(event, 'path') ?? ''
  const header = getHeader(event, 'authorization')
  const tokenUser = repo && lfsTokenUserId(header, repo.id)
  const user = tokenUser ? userById(tokenUser) : event.context.user
  const access = repo && accessTo(repo, user)
  const need = (write: boolean) => {
    if (hasAccess(access, write ? 'write' : 'read'))
      return
    if (!user)
      fail(event, 401, 'Sign in with your username and a password or access token')
    fail(event, access ? 403 : 404, access ? 'You can\'t push to this repository' : 'Repository not found')
  }
  const dir = repo && repoDir(useRuntimeConfig().dataDir, repo.owner, repo.name)

  if (path === 'objects/batch' && event.method === 'POST') {
    const { operation, objects } = await readValidatedBody(event, batchBody.parse)
    const upload = operation === 'upload'
    need(upload)
    if (upload && repo!.mirrorUrl)
      fail(event, 403, `A mirror of ${repo!.mirrorUrl}: push there`)
    // The address the client used (it got here, so it works for it); a token for the transfers that follow.
    const base = `${getRequestURL(event, { xForwardedHost: true, xForwardedProto: true }).origin}/${repo!.owner}/${repo!.name}.git/info/lfs/objects`
    const auth = user && { Authorization: `LFS ${lfsToken(user.id, repo!.id)}` }
    const action = (oid: string) => ({ href: `${base}/${oid}`, ...(auth && { header: auth }), expires_in: LFS_TOKEN_SECONDS })
    setResponseHeader(event, 'Content-Type', LFS_JSON)
    return {
      transfer: 'basic',
      hash_algo: 'sha256',
      objects: await Promise.all(objects.map(async ({ oid, size }) => {
        if (!LFS_OID.test(oid))
          return { oid, size, error: { code: 422, message: 'Not a SHA-256' } }
        const have = await hasLfsObject(dir!, { oid, size })
        if (upload)
          return have ? { oid, size } : { oid, size, authenticated: true, actions: { upload: action(oid) } }
        return have ? { oid, size, authenticated: true, actions: { download: action(oid) } } : { oid, size, error: { code: 404, message: 'Object does not exist' } }
      })),
    }
  }

  const oid = /^objects\/([0-9a-f]{64})$/.exec(path)?.[1]
  if (oid && event.method === 'GET') {
    need(false)
    const file = lfsObjectPath(dir!, oid)
    const size = await stat(file).then(s => s.size, () => fail(event, 404, 'Object does not exist'))
    setHeaders(event, { 'Content-Type': 'application/octet-stream', 'Content-Length': String(size) })
    return sendStreamed(event, createReadStream(file))
  }

  if (oid && event.method === 'PUT') {
    need(true)
    if (repo!.mirrorUrl)
      fail(event, 403, `A mirror of ${repo!.mirrorUrl}: push there`)
    if (!await saveLfsObject(dir!, oid, event.node.req))
      fail(event, 422, 'The content doesn\'t match its SHA-256')
    return null
  }

  throw createError({ statusCode: 404, message: t('Not part of the Git LFS API here') })
})
