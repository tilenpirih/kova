// CI's clock, on one worker (cluster.ts): jobs whose runner stopped reporting (crashed, lost its network) fail after ten
// minutes, artifacts past their days go, and scheduled workflows start in their minute. Each minute once: a timer that
// fires late handles the minutes it passed (a few at most), one that fires early waits; minutes while the server was
// down aren't made up, as on GitHub.
export default defineNitroPlugin(() => {
  if (!isLead)
    return
  // Every repo's crons, read once: from then on refMoved keeps them (actions.ts refreshSchedules).
  refreshAllSchedules()
  void autoMergeAll()
  let done = Math.floor(Date.now() / 60_000)
  let busy = false
  setInterval(async () => {
    if (busy)
      return
    busy = true
    try {
      failLostJobs()
      await deleteExpiredArtifacts()
      const minute = Math.floor(Date.now() / 60_000)
      for (let m = Math.max(done + 1, minute - 4); m <= minute; m++) {
        done = m
        await scheduledRuns(new Date(m * 60_000))
      }
    }
    catch (error) {
      console.warn(`[actions] ${(error as Error).message}`)
    }
    finally {
      busy = false
    }
  }, 20_000).unref()
})
