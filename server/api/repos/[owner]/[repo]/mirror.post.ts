import { z } from 'zod'

const body = z.object({ action: z.enum(['sync', 'stop']) })

/** A pull mirror: fetch from its source now, or stop mirroring (it becomes a repository of its own, open to pushes). */
export default defineEventHandler(async event => {
  const { repo } = await openRepo(event, 'maintain')
  if (!repo.mirrorUrl)
    throw createError({ statusCode: 400, statusMessage: 'Not a mirror' })
  const input = await readValidatedBody(event, body.parse)
  if (input.action === 'stop') {
    run('UPDATE repos SET mirror_url = NULL, mirror_synced_at = NULL, mirror_error = NULL WHERE id = ?', repo.id)
    return { ok: true }
  }
  await syncMirror(repo)
  const after = one<{ error: string | null }>('SELECT mirror_error AS error FROM repos WHERE id = ?', repo.id)
  if (after?.error)
    throw createError({ statusCode: 502, statusMessage: after.error })
  return { ok: true }
})
