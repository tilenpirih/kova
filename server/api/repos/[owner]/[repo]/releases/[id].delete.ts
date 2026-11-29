import { rm } from 'node:fs/promises'

/** The release and its files; the tag stays. */
export default defineEventHandler(async event => {
  const { repo, access } = await openRepo(event)
  requireWrite(access)
  const id = Number(getRouterParam(event, 'id'))
  const assets = all<{ id: number }>('SELECT a.id FROM release_assets a JOIN releases r ON r.id = a.release_id WHERE r.id = ? AND r.repo_id = ?', id, repo.id)
  run('DELETE FROM releases WHERE id = ? AND repo_id = ?', id, repo.id)
  await Promise.all(assets.map(a => rm(assetPath(event, repo.id, a.id), { force: true })))
  return { ok: true }
})
