import { mkdir, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'

// The page crops and shrinks the picture to 256 px before sending it (no image library on the server).
const TYPES: Record<string, string> = { 'image/webp': 'webp', 'image/png': 'png', 'image/jpeg': 'jpg' }
const MAX_BYTES = 256 * 1024

/** A new profile picture (multipart field `avatar`). */
export default defineEventHandler(async event => {
  const user = requireUser(event)
  const file = (await readMultipartFormData(event))?.find(part => part.name === 'avatar')
  const ext = file?.type && TYPES[file.type]
  if (!file || !ext)
    throw createError({ statusCode: 400, statusMessage: 'A WebP, PNG or JPEG picture, please' })
  if (file.data.length > MAX_BYTES)
    throw createError({ statusCode: 413, statusMessage: 'The picture can be 256 KB at most' })
  const dir = join(useRuntimeConfig(event).dataDir, 'uploads', 'avatars')
  await mkdir(dir, { recursive: true })
  await Promise.all(Object.values(TYPES).map(old => rm(join(dir, `${user.id}.${old}`), { force: true })))
  await writeFile(join(dir, `${user.id}.${ext}`), file.data)
  // "<ext>:<version>": the URL carries the version, so browsers fetch the new one.
  run('UPDATE users SET avatar = ? WHERE id = ?', `${ext}:${Date.now()}`, user.id)
  return { ok: true }
})
