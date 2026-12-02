import { randomBytes } from 'node:crypto'
import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'

const MAX_BYTES = 10 * 1024 * 1024

/** A picture for issue or comment text (multipart field `file`); its URL, served by routes/[owner]/[repo]/uploads. */
export default defineEventHandler(async event => {
  requireUser(event)
  const { repo } = await openRepo(event)
  // Before reading: the whole body is held in memory.
  if (Number(getHeader(event, 'content-length')) > MAX_BYTES + 65_536)
    throw createError({ statusCode: 413, statusMessage: 'A picture can be 10 MB at most' })
  const file = (await readMultipartFormData(event))?.find(part => part.name === 'file')
  const ext = Object.keys(UPLOAD_TYPES).find(e => UPLOAD_TYPES[e] === file?.type)
  if (!file || !ext)
    throw createError({ statusCode: 400, statusMessage: 'A PNG, JPEG, GIF or WebP picture, please' })
  if (file.data.length > MAX_BYTES)
    throw createError({ statusCode: 413, statusMessage: 'A picture can be 10 MB at most' })
  const dir = uploadsDir(event, repo.id)
  await mkdir(dir, { recursive: true })
  const name = `${randomBytes(12).toString('base64url')}.${ext}`
  // Without what the camera wrote (where a photo was taken): server/utils/metadata.ts.
  await writeFile(join(dir, name), stripMetadata(file.data, file.type!))
  return { url: `/${repo.owner}/${repo.name}/uploads/${name}` }
})
