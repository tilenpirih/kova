const PER_PAGE = 30

/**
 * History at `?spec=<ref>/<path>` (or `?ref=` and `?path=`), newest first, 30 a `?page=` (from 1): all of it, or commits with `?q=` in their
 * message (or that SHA), by `?author=` (in their name or email).
 */
export default defineEventHandler(async event => {
  const { dir, repo } = await openRepo(event)
  const query = getQuery(event)
  const at = await openQuerySpec(event, dir)
  const page = Math.max(1, Math.floor(Number(query.page)) || 1)
  // One more than a page tells whether there's a next one.
  const [message, author] = [query.q, query.author].map(v => String(v ?? '').trim().slice(0, 200))
  const bySha = /^[0-9a-f]{7,64}$/i.test(message!) && await resolveSpec(dir, message!)
  const commits = bySha
    ? await log(dir, bySha.commit, { count: 1 })
    : await log(dir, at.commit, { path: at.path, skip: (page - 1) * PER_PAGE, count: PER_PAGE + 1, message, author })
  const shown = commits.slice(0, PER_PAGE)
  return { ref: at.ref, path: at.path, commits: shown, more: commits.length > PER_PAGE, checks: combinedStates(repo.id, shown.map(c => c.sha)) }
})
