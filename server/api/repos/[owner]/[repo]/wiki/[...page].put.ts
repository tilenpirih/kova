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
    throw createError({ statusCode: 404, message: $t('No such page') })
  // Refused only if this page changed since the editor opened (a picture uploaded meanwhile moves the wiki too).
  if (input.base !== head) {
    const was = input.base && /^[0-9a-f]{40,64}$/.test(input.base) ? await treeEntry(dir, input.base, from).catch(() => undefined) : undefined
    if (was?.sha !== (await treeEntry(dir, head, from))?.sha)
      throw createError({ statusCode: 409, message: $t('Someone changed this page since you opened it: copy your text, reload and try again') })
  }
  // The same title keeps the file as it is (a pushed one may be named otherwise); a title without a folder stays in
  // the page's folder, one with a folder (Guides/Setup) moves it there.
  const folder = from.includes('/') ? from.slice(0, from.lastIndexOf('/') + 1) : ''
  const path = input.title === pageTitle(from) ? from : `${input.title.includes('/') ? '' : folder}${pageSlug(input.title)}.md`
  if (path !== from && await treeEntry(dir, head, path))
    throw createError({ statusCode: 409, message: $t('There is a page {path} already', { path: pageTitle(path) }) })
  const changes = path === from ? [{ path, content: input.content }] : [{ path, content: input.content }, { path: from, content: null }]
  await saveWiki(event, dir, head, changes, input.message || `Update ${pageTitle(path)}`) // i18n: a commit message, in the repository's words, not the reader's
  return { slug: path.slice(0, -3) }
})
