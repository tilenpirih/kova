import { randomBytes } from 'node:crypto'
import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'

/** A picture or video for issue or comment text (multipart field `file`); its URL, served by routes/[owner]/[repo]/uploads. */
export default defineEventHandler(async event => {
  requireUser(event)
  const { repo } = await openRepo(event)
  const file = (await readMultipartFormData(event))?.find(part => part.name === 'file')
  const ext = Object.keys(UPLOAD_TYPES).find(e => UPLOAD_TYPES[e] === file?.type)
  if (!file?.type || !ext)
    throw createError({ statusCode: 400, message: t('A PNG, JPEG, GIF or WebP picture or an MP4, MOV or WebM video, please') })
  if (file.data.length > uploadMax(file.type) * 1024 ** 2)
    throw createError({ statusCode: 413, message: uploadTooBig(file.type) })
  const dir = uploadsDir(repo.id)
  await mkdir(dir, { recursive: true })
  const name = `${randomBytes(12).toString('base64url')}.${ext}`
  // Without what the camera wrote (where a photo was taken): server/utils/metadata.ts.
  await writeFile(join(dir, name), stripMetadata(file.data, file.type))
  return { url: `/${repo.owner}/${repo.name}/uploads/${name}` }
})
