const PER_PAGE = 30

/** History at `?spec=<ref>/<path>`, newest first, 30 a `?page=` (from 1). */
export default defineEventHandler(async event => {
  const { dir, repo } = await openRepo(event)
  const query = getQuery(event)
  const at = await openSpec(dir, String(query.spec ?? ''))
  const page = Math.max(1, Math.floor(Number(query.page)) || 1)
  // One more than a page tells whether there's a next one.
  const commits = await log(dir, at.commit, { path: at.path, skip: (page - 1) * PER_PAGE, count: PER_PAGE + 1 })
  const shown = commits.slice(0, PER_PAGE)
  return { ref: at.ref, path: at.path, commits: shown, more: commits.length > PER_PAGE, checks: combinedStates(repo.id, shown.map(c => c.sha)) }
})
