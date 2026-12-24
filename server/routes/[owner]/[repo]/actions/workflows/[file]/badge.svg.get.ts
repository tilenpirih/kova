/**
 * A workflow's badge for a README, at GitHub's and Gitea's address: whether its last run on a branch passed (?branch=,
 * else the default one), of one event if asked (?event=push).
 */
export default defineEventHandler(async event => {
  const { repo, dir } = await openRepo(event)
  const file = decodeURIComponent(getRouterParam(event, 'file')!)
  const { branch, event: of } = getQuery(event)
  const ref = `refs/heads/${typeof branch === 'string' && branch ? branch : await defaultBranch(dir, await listRefs(dir))}`
  const last = one<{ name: string, status: string }>(
    `SELECT name, status FROM action_runs
     WHERE repo_id = ? AND ref = ? AND substr(workflow, -length(?) - 1) = '/' || ? AND status IN ('success', 'failure') ${typeof of === 'string' ? 'AND event = ?' : ''}
     ORDER BY id DESC LIMIT 1`,
    repo.id,
    ref,
    file,
    file,
    ...(typeof of === 'string' ? [of] : []),
  )
  // Asked again each time: a badge that says "passing" an hour after it broke is worse than none.
  setHeaders(event, { 'Content-Type': 'image/svg+xml; charset=utf-8', 'Cache-Control': repo.private ? 'private, no-cache' : 'no-cache', 'Content-Security-Policy': 'default-src \'none\'' })
  // i18n: the same words for everyone, as the page it's on may be in another language
  const [words, color] = !last ? ['no status', 'none'] as const : last.status === 'success' ? ['passing', 'good'] as const : ['failing', 'bad'] as const
  return badge(last?.name ?? file.replace(/\.ya?ml$/, ''), words, color)
})
