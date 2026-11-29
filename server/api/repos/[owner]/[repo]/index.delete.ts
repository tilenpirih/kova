import { rm } from 'node:fs/promises'

/** The repo and everything in it: its git data, issues, time entries. */
export default defineEventHandler(async event => {
  const { repo, dir } = await openRepo(event, 'admin')
  run('DELETE FROM repos WHERE id = ?', repo.id)
  await rm(dir, { recursive: true, force: true })
  return { ok: true }
})
