/** A file in the repo's wiki (a picture on a page), `/owner/repo/wiki-files/<path>`, as raw serves the code's. */
export default defineEventHandler(async event => {
  const { repo } = await openRepo(event)
  const dir = wikiDir(repo)
  const head = await wikiHead(dir)
  if (!head)
    throw createError({ statusCode: 404, statusMessage: 'No such file' })
  return sendBlob(event, dir, head, getRouterParam(event, 'path', { decode: true }) ?? '')
})
