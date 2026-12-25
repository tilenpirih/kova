const PER_PAGE = 30

/**
 * History at `?spec=<ref>/<path>` (or `?ref=` and `?path=`), newest first, 30 a `?page=` (from 1): all of it, or commits with `?q=` in their
 * message (or that SHA), by `?author=` (in their name or email).
 */
export default defineEventHandler(async event => {
  const { dir, repo } = await openRepo(event)
  const query = getQuery(event)
  const at = await openQuerySpec(event, dir)
  const page = whole(query.page, 1)
  // One more than a page tells whether there's a next one.
  const [message, author] = [query.q, query.author].map(v => String(v ?? '').trim().slice(0, 200))
  const bySha = /^[0-9a-f]{7,64}$/i.test(message!) && await resolveSpec(dir, message!)
  const commits = bySha
    ? await log(dir, bySha.commit, { count: 1 })
    : await log(dir, at.commit, { path: at.path, skip: (page - 1) * PER_PAGE, count: PER_PAGE + 1, message, author })
  const shown = commits.slice(0, PER_PAGE)
  const shas = shown.map(c => c.sha)
  // The end of a file's history may be where it was renamed: from there it goes on under the old name.
  const oldest = at.path && !message && !author && commits.length <= PER_PAGE ? shas.at(-1) : undefined
  const renamed = oldest && await renamedFrom(dir, oldest, at.path)
  const signatures = await commitSignatures(dir, shas)
  return { ref: at.ref, path: at.path, commits: shown, more: commits.length > PER_PAGE, renamed: renamed || undefined, checks: combinedStates(repo.id, shas), verified: Object.fromEntries(shas.filter(s => signatures[s]?.verified).map(s => [s, signatures[s]!.by!])) }
})
