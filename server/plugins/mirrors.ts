// Pull mirrors fetch from their source every hour, one at a time; the first round a minute after start. Push mirrors
// that failed, or that a restart kept from their push, try again as often. One worker runs the rounds (cluster.ts).
const EVERY = 3600_000

export default defineNitroPlugin(() => {
  if (!isLead)
    return
  let running = false
  async function tick() {
    if (running)
      return
    running = true
    try {
      await round()
    }
    catch (error) {
      console.warn(`[mirrors] ${(error as Error).message}`)
    }
    finally {
      running = false
    }
  }
  async function round() {
    const due = new Date(Date.now() - EVERY + 60_000).toISOString()
    for (const repo of all<RepoRow>(`SELECT ${REPO_COLUMNS} FROM repos r JOIN users o ON o.id = r.owner_id WHERE r.mirror_url IS NOT NULL AND r.archived_at IS NULL AND (r.mirror_synced_at IS NULL OR r.mirror_synced_at < ?)`, due))
      await syncMirror(repo)
    // Push mirrors whose last push failed, or never came (it waits a few seconds, and the server stopped): after an hour.
    // Others are pushed whenever a branch moves.
    const behind = `EXISTS (SELECT 1 FROM push_mirrors m WHERE m.repo_id = r.id
      AND CASE WHEN m.synced_at IS NULL THEN m.created_at < ? WHEN m.error IS NULL THEN m.synced_at < r.pushed_at AND r.pushed_at < ? ELSE m.synced_at < ? END)`
    for (const repo of all<RepoRow>(`SELECT ${REPO_COLUMNS} FROM repos r JOIN users o ON o.id = r.owner_id WHERE ${behind}`, due, due, due))
      await pushMirrors(repo)
  }
  setTimeout(() => {
    tick()
    setInterval(tick, 5 * 60_000).unref()
  }, 60_000).unref()
})
