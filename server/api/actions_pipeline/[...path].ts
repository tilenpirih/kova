import { createReadStream } from 'node:fs'
import { stat } from 'node:fs/promises'
import { join } from 'node:path'

// CI artifacts, v3 (actions/upload-artifact@v3, download-artifact@v3; server/utils/artifacts.ts): act_runner sets
// ACTIONS_RUNTIME_URL to <site>/api/actions_pipeline/, under which the toolkit asks for
//   POST  _apis/pipelines/workflows/<run>/artifacts                   a container for an artifact
//   PUT   _apis/pipelines/workflows/<run>/artifacts/<id>?itemPath=…   a chunk of one of its files
//   PATCH _apis/pipelines/workflows/<run>/artifacts?artifactName=…    the upload is done
//   GET   _apis/pipelines/workflows/<run>/artifacts                   the run's artifacts
//   GET   _apis/pipelines/workflows/<run>/artifacts/<id>?itemPath=…   an artifact's files
//   GET   …/artifacts/<id>/download?itemPath=…                        one file
// with the job's runtime token. A file's path starts with its artifact's name.

export default defineEventHandler(async event => {
  const match = /^_apis\/pipelines\/workflows\/(\d+)\/artifacts(?:\/(\d+)(\/download)?)?$/.exec(getRouterParam(event, 'path') ?? '')
  if (!match)
    throw createError({ statusCode: 404, statusMessage: 'Not found' })
  const job = artifactJob(event)
  if (!job || job.runId !== Number(match[1]))
    throw createError({ statusCode: 401, statusMessage: 'Not this job\'s run' })
  const query = getQuery(event)
  const base = `${getRequestURL(event, { xForwardedHost: true, xForwardedProto: true }).origin}/api/actions_pipeline/_apis/pipelines/workflows/${job.runId}/artifacts`
  const item = (a: ArtifactRow) => ({ containerId: a.id, size: a.size, signedContent: null, fileContainerResourceUrl: `${base}/${a.id}`, type: 'actions_storage', name: a.name, url: `${base}/${a.id}` })

  if (!match[2]) {
    if (event.method === 'POST') {
      const body = await readBody<{ Name?: string, RetentionDays?: number }>(event)
      const name = String(body?.Name ?? '')
      if (!validArtifactName(name))
        throw createError({ statusCode: 400, statusMessage: `Not an artifact name: "${name}"` })
      const artifact = await openArtifact(job, name, 3, Number(body?.RetentionDays) || undefined)
      if (!artifact)
        throw createError({ statusCode: 409, statusMessage: `An artifact "${name}" is in this run already` })
      setResponseStatus(event, 201)
      return item(artifact)
    }
    if (event.method === 'PATCH') {
      const artifact = artifactByName(job.runId, String(query.artifactName ?? ''))
      if (!artifact || artifact.version !== 3)
        throw createError({ statusCode: 404, statusMessage: 'No such artifact' })
      await finishV3(artifact, job)
      return item(artifactById(job.runId, artifact.id)!)
    }
    if (event.method === 'GET') {
      const list = runArtifacts(job.runId, 3)
      return { count: list.length, value: list.map(item) }
    }
    throw createError({ statusCode: 405, statusMessage: 'Method not allowed' })
  }

  const artifact = artifactById(job.runId, Number(match[2]))
  if (!artifact || artifact.version !== 3)
    throw createError({ statusCode: 404, statusMessage: 'No such artifact' })
  const dir = artifactDir(job.repoId, artifact.id)
  const itemPath = String(query.itemPath ?? '')
  // The path below the artifact's name.
  const inner = itemPath.startsWith(`${artifact.name}/`) ? itemPath.slice(artifact.name.length + 1) : ''

  if (event.method === 'PUT' && !match[3]) {
    if (artifact.done && artifact.jobId === job.id)
      throw createError({ statusCode: 409, statusMessage: 'This upload is finished' })
    const gzip = getHeader(event, 'content-encoding') === 'gzip'
    const file = within(join(dir, gzip ? `gzip-${job.id}` : 'files'), inner)
    const range = /^bytes (\d+)--?\d+\/\d+$/.exec(getHeader(event, 'content-range') ?? '')
    if (!file || !range)
      throw createError({ statusCode: 400, statusMessage: 'Needs itemPath under the artifact\'s name and a Content-Range' })
    await writeChunk(file, Number(range[1]), event.node.req)
    return { ok: true }
  }

  if (event.method === 'GET' && !match[3]) {
    const files = await filesUnder(join(dir, 'files'))
    const value = await Promise.all(files.map(async path => ({
      containerId: artifact.id,
      path: `${artifact.name}/${path}`,
      itemType: 'file',
      status: 'created',
      fileLength: (await stat(join(dir, 'files', ...path.split('/')))).size,
      contentLocation: `${base}/${artifact.id}/download?itemPath=${encodeURIComponent(`${artifact.name}/${path}`)}`,
    })))
    return { count: value.length, value }
  }

  if (event.method === 'GET' && match[3]) {
    const file = within(join(dir, 'files'), inner)
    if (!file || !artifact.done)
      throw createError({ statusCode: 404, statusMessage: 'No such file' })
    const size = await stat(file).then(s => s.size, () => undefined)
    if (size === undefined)
      throw createError({ statusCode: 404, statusMessage: 'No such file' })
    setHeaders(event, { 'Content-Type': 'application/octet-stream', 'Content-Length': String(size) })
    return sendStreamed(event, createReadStream(file))
  }
  throw createError({ statusCode: 405, statusMessage: 'Method not allowed' })
})
