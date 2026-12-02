// Scheduled git maintenance: every six hours (the first ten minutes after start), `housekeep` in each repository, one
// at a time: a gc for one without a bitmap yet, else `git maintenance run --auto`, which only works when git's
// thresholds say so (loose objects, many packs), so most runs are a few milliseconds per repo. Pushes and imports
// also ask for it a minute later (housekeepSoon). One worker runs the rounds (cluster.ts).
export default defineNitroPlugin(() => {
  if (!isLead)
    return
  const { dataDir } = useRuntimeConfig()
  let running = false
  async function tick() {
    if (running)
      return
    running = true
    for (const { owner, name } of await listRepos(dataDir))
      await housekeep(repoDir(dataDir, owner, name)!).catch(error => console.warn(`[maintenance] ${owner}/${name}: ${error.message}`))
    running = false
  }
  setTimeout(() => {
    tick()
    setInterval(tick, 6 * 3600_000).unref()
  }, 10 * 60_000).unref()
})
