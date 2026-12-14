import { mkdir, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'

const MAX_BYTES = 512 * 1024

/** A new logo (multipart field `logo`): also the favicon. */
export default defineEventHandler(async event => {
  requireAdmin(event)
  const file = (await readMultipartFormData(event))?.find(part => part.name === 'logo')
  const ext = Object.entries(LOGO_TYPES).find(([, type]) => type === file?.type)?.[0]
  if (!file || !ext)
    throw createError({ statusCode: 400, message: $t('A PNG, JPEG, WebP, GIF, SVG or ICO image, please') })
  if (file.data.length > MAX_BYTES)
    throw createError({ statusCode: 413, message: $t('The logo can be 512 KB at most') })
  const dir = join(useRuntimeConfig().dataDir, 'uploads')
  await mkdir(dir, { recursive: true })
  await Promise.all(Object.keys(LOGO_TYPES).map(old => rm(join(dir, `logo.${old}`), { force: true })))
  await writeFile(join(dir, `logo.${ext}`), file.data)
  audit(event, 'site.logo', { type: 'site' })
  return saveSite({ logo: ext })
})
