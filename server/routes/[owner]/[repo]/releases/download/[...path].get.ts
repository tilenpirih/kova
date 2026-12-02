import { createReadStream } from 'node:fs'

/** A release's file at GitHub's address: /owner/repo/releases/download/<tag>/<name>. Counts the download. */
export default defineEventHandler(async event => {
  const { repo, access } = await openRepo(event)
  const path = getRouterParam(event, 'path', { decode: true }) ?? ''
  const slash = path.lastIndexOf('/')
  const asset = one<{ id: number, name: string, size: number, draft: number }>(
    `SELECT a.id, a.name, a.size, r.draft FROM release_assets a JOIN releases r ON r.id = a.release_id
     WHERE r.repo_id = ? AND r.tag = ? AND a.name = ?`,
    repo.id,
    path.slice(0, slash),
    path.slice(slash + 1),
  )
  if (!asset || (asset.draft && !hasAccess(access, 'write')))
    throw createError({ statusCode: 404, statusMessage: 'No such file' })
  run('UPDATE release_assets SET downloads = downloads + 1 WHERE id = ?', asset.id)
  setHeaders(event, {
    'Content-Type': 'application/octet-stream',
    'Content-Length': String(asset.size),
    'Content-Disposition': `attachment; filename*=UTF-8''${encodeURIComponent(asset.name)}`,
    'X-Content-Type-Options': 'nosniff',
    'Content-Security-Policy': 'sandbox',
  })
  return sendStreamed(event, createReadStream(assetPath(event, repo.id, asset.id)))
})
