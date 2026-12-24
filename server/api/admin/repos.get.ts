import { stat } from 'node:fs/promises'
import { join } from 'node:path'

/**
 * Every repository with what it takes on disk (null: not measured yet, `measuring` says more are coming), and the data
 * folder's totals: repositories, uploads, database.
 */
export default defineEventHandler(async event => {
  requireAdmin(event)
  const dataDir = useRuntimeConfig().dataDir
  const rows = all<{ owner: string, name: string, private: number, archivedAt: string | null, pushedAt: string | null }>(
    `SELECT o.name AS owner, r.name, r.private, r.archived_at AS archivedAt, r.pushed_at AS pushedAt FROM repos r JOIN users o ON o.id = r.owner_id ORDER BY o.name, r.name`,
  ).map(r => ({ ...r, dir: repoDir(dataDir, r.owner, r.name)! }))
  // A git process each: with thousands, the page shows what is known after a second and asks again for the rest.
  const measuring = await measureRepos(rows.map(r => ({ dir: r.dir, wiki: wikiDir(r) })), 1000)
  const repos = rows.map(({ dir, ...r }) => ({ ...r, private: !!r.private, bytes: knownSize(dir) ?? null }))
  const database = (await Promise.all(['app.db', 'app.db-wal'].map(f => stat(join(dataDir, f)).then(s => s.size, () => 0)))).reduce((a, b) => a + b, 0)
  return {
    repos,
    measuring,
    storage: { repos: repos.reduce((sum, r) => sum + (r.bytes ?? 0), 0), uploads: await folderSize(join(dataDir, 'uploads')), database },
  }
})
