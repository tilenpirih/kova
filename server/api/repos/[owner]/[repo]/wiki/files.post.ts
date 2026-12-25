import { randomBytes } from 'node:crypto'

const MAX_BYTES = 10 * 1024 * 1024

/**
 * A file for the wiki's pages (multipart field `file`), any kind up to 10 MB: committed into the wiki itself, under
 * uploads/, so it clones and backs up with it. Its URL (wiki-files) and whether a page shows it
 * (a picture, a video, a sound).
 */
export default defineEventHandler(async event => {
  const { repo } = await openRepo(event, 'write')
  if (Number(getHeader(event, 'content-length')) > MAX_BYTES + 65_536)
    throw createError({ statusCode: 413, message: t('A file can be 10 MB at most') })
  const file = (await readMultipartFormData(event))?.find(part => part.name === 'file')
  if (!file?.data.length)
    throw createError({ statusCode: 400, message: t('No file') })
  if (file.data.length > MAX_BYTES)
    throw createError({ statusCode: 413, message: t('A file can be 10 MB at most') })
  const dir = wikiDir(repo)
  if (!await isRepo(dir))
    await gitInit(dir)
  // A few random letters first, so two files of the same name don't collide.
  const clean = (file.filename ?? 'file').replace(/[^\w.-]+/g, '-').replace(/^[.-]+/, '').slice(-80) || 'file'
  const path = `uploads/${randomBytes(4).toString('hex')}-${clean}`
  // A picture without what the camera wrote (server/utils/metadata.ts); any other file as it came.
  await saveWiki(event, dir, await wikiHead(dir), [{ path, content: stripMetadata(file.data, file.type ?? '') }], `Upload ${clean}`) // i18n: a commit message, in the repository's words, not the reader's
  return { url: `/${repo.owner}/${repo.name}/wiki-files/${path}`, image: /^(?:image|video|audio)\//.test(file.type ?? '') }
})
