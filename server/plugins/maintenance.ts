// Scheduled git maintenance: every six hours (the first ten minutes after start), `git maintenance run --auto` in each
// repository, one at a time. It only works when git's thresholds say so (loose objects, many packs), so most runs are
// a few milliseconds per repo.
export default defineNitroPlugin(() => {
  const { dataDir } = useRuntimeConfig()
  let running = false
  async function tick() {
    if (running)
      return
    running = true
    for (const { owner, name } of await listRepos(dataDir))
      await git(repoDir(dataDir, owner, name)!, ['maintenance', 'run', '--auto', '--quiet'], { timeout: 30 * 60_000 }).catch(error => console.warn(`[maintenance] ${owner}/${name}: ${error.message}`))
    running = false
  }
  setTimeout(() => {
    tick()
    setInterval(tick, 6 * 3600_000).unref()
  }, 10 * 60_000).unref()
})
