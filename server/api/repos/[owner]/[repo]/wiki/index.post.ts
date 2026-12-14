import { z } from 'zod'

const body = z.object({
  title: z.string().trim().min(1).max(200),
  content: z.string().max(1024 * 1024),
  message: z.string().trim().max(500).default(''),
})

/** A new page (the first one makes the wiki). */
export default defineEventHandler(async event => {
  const { repo } = await openRepo(event, 'write')
  const input = await readValidatedBody(event, body.parse)
  const dir = wikiDir(repo)
  if (!await isRepo(dir))
    await gitInit(dir)
  const head = await wikiHead(dir)
  const path = `${pageSlug(input.title)}.md`
  if (head && await treeEntry(dir, head, path))
    throw createError({ statusCode: 409, message: $t('There is a page {path} already', { path: pageTitle(path) }) })
  await saveWiki(event, dir, head, [{ path, content: input.content }], input.message || `Create ${pageTitle(path)}`) // i18n: a commit message, in the repository's words, not the reader's
  return { slug: path.slice(0, -3) }
})
