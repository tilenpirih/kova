import { createReadStream } from 'node:fs'
import { stat } from 'node:fs/promises'
import { Readable } from 'node:stream'

/** An artifact of one of the repo's runs, as a zip: v4's as uploaded, v3's folder zipped on the way. */
export default defineEventHandler(async event => {
  const { repo } = await openRepo(event)
  const artifact = one<{ id: number, name: string, version: number, createdAt: string }>(
    `SELECT a.id, a.name, a.version, a.created_at AS createdAt FROM action_artifacts a JOIN action_runs r ON r.id = a.run_id
     WHERE a.id = ? AND r.repo_id = ? AND a.done = 1`,
    Number(getRouterParam(event, 'id')),
    repo.id,
  )
  if (!artifact)
    throw createError({ statusCode: 404, message: $t('No such artifact (they go after their days)') })
  const dir = artifactDir(repo.id, artifact.id)
  setHeader(event, 'Content-Disposition', `attachment; filename*=UTF-8''${encodeURIComponent(`${artifact.name}.zip`)}`)
  setHeader(event, 'Content-Type', 'application/zip')
  if (artifact.version === 4) {
    const zip = `${dir}/artifact.zip`
    setHeader(event, 'Content-Length', (await stat(zip)).size)
    return sendStreamed(event, createReadStream(zip))
  }
  const files = `${dir}/files`
  const { length, chunks } = await zipFiles(files, await filesUnder(files), new Date(artifact.createdAt))
  setHeader(event, 'Content-Length', length)
  return sendStreamed(event, Readable.from(chunks))
})
