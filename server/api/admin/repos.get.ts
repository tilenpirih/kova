import { readdir, stat } from 'node:fs/promises'
import { join } from 'node:path'

/** Every repository with what it takes on disk, and the data folder's totals: repositories, uploads, database. */
export default defineEventHandler(async event => {
  requireAdmin(event)
  const dataDir = useRuntimeConfig().dataDir
  const rows = all<{ owner: string, name: string, private: number, archivedAt: string | null, pushedAt: string | null }>(
    `SELECT o.name AS owner, r.name, r.private, r.archived_at AS archivedAt, r.pushed_at AS pushedAt FROM repos r JOIN users o ON o.id = r.owner_id ORDER BY o.name, r.name`,
  )
  const folderSize = async (dir: string) => (await readdir(dir, { recursive: true, withFileTypes: true }).catch(() => []))
    .filter(e => e.isFile())
    .reduce(async (sum, e) => (await sum) + ((await stat(join(e.parentPath, e.name)).catch(() => undefined))?.size ?? 0), Promise.resolve(0))
  // Its Git LFS files and its wiki (its uploads are in the uploads' total).
  const size = async (dir: string, wiki: string) => await repoSize(dir) + await folderSize(join(dir, 'lfs')) + (await isRepo(wiki) ? await repoSize(wiki) : 0)
  // ponytail: one count-objects per repo, eight at a time; cache the sizes if there are thousands.
  const repos: (typeof rows[number] & { bytes: number })[] = []
  for (let i = 0; i < rows.length; i += 8)
    repos.push(...await Promise.all(rows.slice(i, i + 8).map(async r => ({ ...r, bytes: await size(repoDir(dataDir, r.owner, r.name)!, wikiDir(r)) }))))
  const database = (await Promise.all(['app.db', 'app.db-wal'].map(f => stat(join(dataDir, f)).then(s => s.size, () => 0)))).reduce((a, b) => a + b, 0)
  return {
    repos: repos.map(r => ({ ...r, private: !!r.private })),
    storage: { repos: repos.reduce((sum, r) => sum + r.bytes, 0), uploads: await folderSize(join(dataDir, 'uploads')), database },
  }
})
