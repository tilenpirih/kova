/**
 * A page: its text and HTML, and the commit that last changed it; `?at=<sha>` as it was then. `?history` instead:
 * the commits that changed it, newest first.
 */
export default defineEventHandler(async event => {
  const { repo } = await openRepo(event)
  const dir = wikiDir(repo)
  const head = await wikiHead(dir)
  let path = `${getRouterParam(event, 'page', { decode: true })}.md`
  const query = getQuery(event)
  const at = query.at ? await openCommit(dir, String(query.at)) : head
  let entry = at ? await treeEntry(dir, at, path) : undefined
  // Names case aside, as GitHub's wikis go: a migrated one's home.md is its Home, and [[FAQ]] its faq.md.
  const named = at && entry?.type !== 'blob' && (await wikiPages(dir, at)).find(p => p.path.toLowerCase() === path.toLowerCase())
  if (named) {
    path = named.path
    entry = await treeEntry(dir, at, path)
  }
  if (entry?.type !== 'blob')
    throw createError({ statusCode: 404, statusMessage: 'No such page' })
  if (query.history !== undefined)
    return { history: await log(dir, head!, { path, count: 100 }) }
  const markdown = await git(dir, ['cat-file', 'blob', entry.sha])
  return {
    slug: path.slice(0, -3),
    title: pageTitle(path),
    markdown,
    html: renderWiki(markdown, repo),
    head,
    at: at === head ? null : at,
    last: (await log(dir, at!, { path, count: 1 }))[0] ?? null,
  }
})
