import { z } from 'zod'

const body = z.object({
  title: z.string().trim().min(1).max(200),
  content: z.string().max(1024 * 1024),
  message: z.string().trim().max(500).default(''),
  /** The wiki's head when the editor opened: a page someone changed meanwhile is refused, not overwritten. */
  base: z.string().nullable(),
})

/** Changes a page; a new title renames it. */
export default defineEventHandler(async event => {
  const { repo } = await openRepo(event, 'write')
  const input = await readValidatedBody(event, body.parse)
  const dir = wikiDir(repo)
  const head = await wikiHead(dir)
  const from = `${getRouterParam(event, 'page', { decode: true })}.md`
  if (!head || !await treeEntry(dir, head, from))
    throw createError({ statusCode: 404, statusMessage: 'No such page' })
  if (input.base !== head)
    throw createError({ statusCode: 409, statusMessage: 'The wiki changed since you opened this page: copy your text, reload and try again' })
  // The same title keeps the file as it is (a pushed one may be named otherwise, or sit in a folder).
  const path = input.title === pageTitle(from) ? from : `${pageSlug(input.title)}.md`
  if (path !== from && await treeEntry(dir, head, path))
    throw createError({ statusCode: 409, statusMessage: `There is a page ${pageTitle(path)} already` })
  const changes = path === from ? [{ path, content: input.content }] : [{ path, content: input.content }, { path: from, content: null }]
  await saveWiki(event, dir, head, changes, input.message || `Update ${pageTitle(path)}`)
  return { slug: path.slice(0, -3) }
})
