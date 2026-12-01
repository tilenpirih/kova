/**
 * The wiki's pages (none while it has none) and its newest commit, which an edit sends back as `base`; with `?q=`,
 * the pages that have those words too.
 */
export default defineEventHandler(async event => {
  const { repo } = await openRepo(event)
  const dir = wikiDir(repo)
  const head = await wikiHead(dir)
  const q = String(getQuery(event).q ?? '').trim()
  return {
    head,
    pages: head ? await wikiPages(dir, head) : [],
    results: head && q ? await searchWiki(dir, head, q.slice(0, 200)) : null,
  }
})
