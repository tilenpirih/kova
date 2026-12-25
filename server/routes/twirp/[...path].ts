import type { H3Event } from 'h3'
import { createReadStream } from 'node:fs'
import { stat } from 'node:fs/promises'
import { join } from 'node:path'

// CI artifacts, v4 (server/utils/artifacts.ts): the toolkit's ArtifactService over Twirp (JSON) at the root of
// ACTIONS_RESULTS_URL, as GitHub's results service. The zip itself goes to the signed URL CreateArtifact hands out, as
// Azure Blob blocks (PUT ?comp=block, then ?comp=blocklist), and comes back from the one GetSignedArtifactURL hands out.
// Requests use the proto's field names (workflow_run_backend_id); answers, protobuf JSON's (workflowRunBackendId).

const SERVICE = 'github.actions.results.api.v1.ArtifactService'

const STATUS = { not_found: 404, already_exists: 409, invalid_argument: 400, unauthenticated: 401, failed_precondition: 412, bad_route: 404 }

/** A Twirp error: its code and message at the top of the body, which the toolkit reads. */
function twirpError(event: H3Event, code: keyof typeof STATUS, msg: string) {
  setResponseStatus(event, STATUS[code])
  return { code, msg }
}

/** A field as the proto names it, or as protobuf JSON does. */
const field = (body: Record<string, unknown>, name: string) => body[name] ?? body[name.replace(/_(\w)/g, (_, c: string) => c.toUpperCase())]

export default defineEventHandler(async event => {
  const path = getRouterParam(event, 'path') ?? ''
  if (!path.startsWith(`${SERVICE}/`))
    throw createError({ statusCode: 404, statusMessage: 'Not found' })
  const method = path.slice(SERVICE.length + 1)
  const origin = getRequestURL(event, { xForwardedHost: true, xForwardedProto: true }).origin
  const signed = (what: string) => `${origin}/twirp/${SERVICE}/${what === 'up' ? 'UploadArtifact' : 'DownloadArtifact'}`

  // The blob side: no runtime token, the signature in the URL says which artifact.
  if (method === 'UploadArtifact' || method === 'DownloadArtifact') {
    const what = readToken(String(getQuery(event).sig ?? ''))
    const [kind, id] = what?.split('-').slice(1) ?? []
    const artifact = id ? one<{ id: number, repoId: number, done: number }>('SELECT a.id, r.repo_id AS repoId, a.done FROM action_artifacts a JOIN action_runs r ON r.id = a.run_id WHERE a.id = ?', Number(id)) : undefined
    if (!artifact || kind !== (method === 'UploadArtifact' ? 'up' : 'get'))
      throw createError({ statusCode: 403, statusMessage: 'That link has expired or isn\'t one' })
    const dir = artifactDir(artifact.repoId, artifact.id)
    if (method === 'DownloadArtifact') {
      const size = await stat(join(dir, 'artifact.zip')).then(s => s.size, () => undefined)
      if (event.method !== 'GET' || !artifact.done || size === undefined)
        throw createError({ statusCode: 404, statusMessage: 'No such artifact' })
      setHeaders(event, { 'Content-Type': 'application/zip', 'Content-Length': String(size) })
      return sendStreamed(event, createReadStream(join(dir, 'artifact.zip')))
    }
    if (event.method !== 'PUT' || artifact.done)
      throw createError({ statusCode: 409, statusMessage: 'This upload is finished' })
    const query = getQuery(event)
    if (query.comp === 'block' || query.comp === 'appendblock') {
      await writeChunk(join(dir, 'blocks', blockFile(String(query.blockid ?? ''))), 0, event.node.req)
    }
    else if (query.comp === 'blocklist') {
      await limitBody(event, MAX_BODY)
      const list = await readRawBody(event, 'utf8') ?? ''
      const ids = [...list.matchAll(/<(Latest|Committed|Uncommitted)>([^<]*)<\/\1>/g)].map(m => m[2]!)
      await joinBlocks(dir, ids).catch(() => {
        throw createError({ statusCode: 400, statusMessage: 'A block in the list never came' })
      })
    }
    else {
      // One request with the whole blob (Put Blob).
      await writeChunk(join(dir, 'artifact.zip'), 0, event.node.req)
    }
    setResponseStatus(event, 201)
    return ''
  }

  if (event.method !== 'POST')
    throw createError({ statusCode: 405, statusMessage: 'Method not allowed' })
  const job = artifactJob(event)
  if (!job)
    return twirpError(event, 'unauthenticated', 'Not a running job\'s token')
  await limitBody(event, MAX_STRANGER_BODY)
  const body = (await readBody<Record<string, unknown>>(event)) ?? {}
  // The run and job the toolkit read from the token: this job's, or (listing, downloading) its run's.
  if (String(field(body, 'workflow_run_backend_id') ?? job.runId) !== String(job.runId))
    return twirpError(event, 'unauthenticated', 'Not this job\'s run')
  const name = String(field(body, 'name') ?? '')
  const answer = (a: ArtifactRow) => ({
    workflowRunBackendId: String(a.runId),
    workflowJobRunBackendId: String(a.jobId ?? ''),
    databaseId: String(a.id),
    name: a.name,
    size: String(a.size),
    createdAt: a.createdAt,
  })

  switch (method) {
    case 'CreateArtifact': {
      if (!validArtifactName(name))
        return twirpError(event, 'invalid_argument', `Not an artifact name: "${name}"`)
      const expiresAt = field(body, 'expires_at')
      const days = expiresAt ? (Date.parse(String(expiresAt)) - Date.now()) / 86_400_000 : undefined
      const artifact = await openArtifact(job, name, 4, days)
      if (!artifact)
        return twirpError(event, 'already_exists', `An artifact "${name}" is in this run already`)
      return { ok: true, signedUploadUrl: `${signed('up')}?sig=${signToken(`artifact-up-${artifact.id}`, 6 * 3600)}` }
    }
    case 'FinalizeArtifact': {
      const artifact = artifactByName(job.runId, name)
      const size = artifact ? await stat(join(artifactDir(job.repoId, artifact.id), 'artifact.zip')).then(s => s.size, () => undefined) : undefined
      if (!artifact || artifact.version !== 4 || artifact.jobId !== job.id || size === undefined)
        return twirpError(event, 'not_found', `No upload of "${name}" to finish`)
      if (field(body, 'size') !== undefined && Number(field(body, 'size')) !== size)
        return twirpError(event, 'failed_precondition', `"${name}" came with ${size} bytes, not ${field(body, 'size')}`)
      run('UPDATE action_artifacts SET done = 1, size = ? WHERE id = ?', size, artifact.id)
      return { ok: true, artifactId: String(artifact.id) }
    }
    case 'ListArtifacts': {
      const byName = field(body, 'name_filter') as string | { value?: string } | undefined
      const byId = field(body, 'id_filter') as string | { value?: string } | undefined
      const want = (f: typeof byName) => typeof f === 'object' ? f?.value : f
      return {
        artifacts: runArtifacts(job.runId, 4)
          .filter(a => (!want(byName) || a.name === want(byName)) && (!want(byId) || String(a.id) === String(want(byId))))
          .map(answer),
      }
    }
    case 'GetSignedArtifactURL': {
      const artifact = artifactByName(job.runId, name)
      if (!artifact || artifact.version !== 4 || !artifact.done)
        return twirpError(event, 'not_found', `No artifact "${name}" in this run`)
      return { signedUrl: `${signed('get')}?sig=${signToken(`artifact-get-${artifact.id}`, 3600)}` }
    }
    case 'DeleteArtifact': {
      const artifact = artifactByName(job.runId, name)
      if (!artifact || artifact.version !== 4)
        return twirpError(event, 'not_found', `No artifact "${name}" in this run`)
      await deleteArtifact(job.repoId, artifact.id)
      return { ok: true, artifactId: String(artifact.id) }
    }
  }
  return twirpError(event, 'bad_route', `No method ${method}`)
})
