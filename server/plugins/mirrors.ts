// Pull mirrors fetch from their source every hour, one at a time; the first round a minute after start. Push mirrors
// that failed try again as often. One worker runs the rounds (cluster.ts).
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
    // Push mirrors whose last push failed: again after an hour (one that works is pushed whenever a branch moves).
    for (const repo of all<RepoRow>(`SELECT ${REPO_COLUMNS} FROM repos r JOIN users o ON o.id = r.owner_id WHERE r.id IN (SELECT repo_id FROM push_mirrors WHERE error IS NOT NULL AND synced_at < ?)`, due))
      await pushMirrors(repo)
  }
  setTimeout(() => {
    tick()
    setInterval(tick, 5 * 60_000).unref()
  }, 60_000).unref()
})
