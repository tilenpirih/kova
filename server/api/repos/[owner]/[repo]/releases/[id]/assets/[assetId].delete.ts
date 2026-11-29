import { rm } from 'node:fs/promises'

export default defineEventHandler(async event => {
  const { repo, access } = await openRepo(event)
  requireWrite(access)
  const asset = one<{ id: number }>(
    'SELECT a.id FROM release_assets a JOIN releases r ON r.id = a.release_id WHERE a.id = ? AND r.id = ? AND r.repo_id = ?',
    Number(getRouterParam(event, 'assetId')),
    Number(getRouterParam(event, 'id')),
    repo.id,
  )
  if (!asset)
    throw createError({ statusCode: 404, statusMessage: 'No such file' })
  run('DELETE FROM release_assets WHERE id = ?', asset.id)
  await rm(assetPath(event, repo.id, asset.id), { force: true })
  return { ok: true }
})
