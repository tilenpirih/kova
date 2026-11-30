import { rm } from 'node:fs/promises'

/** The repo and everything in it: its git data and wiki, issues, time entries, pictures. */
export default defineEventHandler(async event => {
  const { repo, dir } = await openRepo(event, 'admin')
  run('DELETE FROM repos WHERE id = ?', repo.id)
  await Promise.all([dir, wikiDir(repo), uploadsDir(event, repo.id)].map(d => rm(d, { recursive: true, force: true })))
  return { ok: true }
})
