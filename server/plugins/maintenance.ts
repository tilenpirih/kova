import { readdir } from 'node:fs/promises'
import { join } from 'node:path'

// Scheduled git maintenance: every six hours (the first ten minutes after start), `housekeep` in each repository, one
// at a time: a gc for one without a bitmap yet, else `git maintenance run --auto`, which only works when git's
// thresholds say so (loose objects, many packs), so most runs are a few milliseconds per repo. Pushes and imports
// also ask for it a minute later (housekeepSoon). Wikis and snippets are repositories too. One worker runs the rounds
// (cluster.ts).
export default defineNitroPlugin(() => {
  if (!isLead)
    return
  const { dataDir } = useRuntimeConfig()
  let running = false
  async function tick() {
    if (running)
      return
    running = true
    try {
      await round()
    }
    catch (error) {
      console.warn(`[maintenance] ${(error as Error).message}`)
    }
    finally {
      running = false
    }
  }
  async function round() {
    // From the database, not the folders: a subgroup's repos lie deeper than their owner's.
    const repos = all<{ owner: string, name: string }>('SELECT o.name AS owner, r.name FROM repos r JOIN users o ON o.id = r.owner_id')
    const snippets = (await readdir(join(dataDir, 'snippets')).catch(() => [])).filter(f => f.endsWith('.git'))
    for (const dir of [...repos.flatMap(r => [repoDir(dataDir, r.owner, r.name)!, wikiDir(r)]), ...snippets.map(f => join(dataDir, 'snippets', f))]) {
      if (await isRepo(dir))
        await housekeep(dir).catch(error => console.warn(`[maintenance] ${dir}: ${error.message}`))
    }
  }
  setTimeout(() => {
    tick()
    setInterval(tick, 6 * 3600_000).unref()
  }, 10 * 60_000).unref()
})
