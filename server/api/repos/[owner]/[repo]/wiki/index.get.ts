/** The wiki's pages (none while it has none) and its newest commit, which an edit sends back as `base`. */
export default defineEventHandler(async event => {
  const { repo } = await openRepo(event)
  const dir = wikiDir(repo)
  const head = await wikiHead(dir)
  return { head, pages: head ? await wikiPages(dir, head) : [] }
})
