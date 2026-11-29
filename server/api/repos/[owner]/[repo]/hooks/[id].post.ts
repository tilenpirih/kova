import { z } from 'zod'

const body = z.discriminatedUnion('action', [
  z.object({ action: z.literal('ping') }),
  z.object({ action: z.literal('redeliver'), delivery: z.number().int() }),
  z.object({ action: z.literal('active'), active: z.boolean() }),
])

/** Ping a webhook, send one of its deliveries again (the same payload, a new delivery id), or pause and resume it. */
export default defineEventHandler(async event => {
  const { repo } = await openRepo(event, 'admin')
  const input = await readValidatedBody(event, body.parse)
  const hook = one<HookRow>('SELECT id, url, secret, events FROM webhooks WHERE id = ? AND repo_id = ?', Number(getRouterParam(event, 'id')), repo.id)
  if (!hook)
    throw createError({ statusCode: 404, statusMessage: 'No such webhook' })
  if (input.action === 'active') {
    run('UPDATE webhooks SET active = ? WHERE id = ?', input.active ? 1 : 0, hook.id)
    return { ok: true }
  }
  if (input.action === 'ping')
    return deliver(hook, 'ping', JSON.stringify({ zen: 'Keep it light.', hook_id: hook.id, repository: { id: repo.id, full_name: `${repo.owner}/${repo.name}` } }))
  const old = one<{ event: string, payload: string }>('SELECT event, payload FROM webhook_deliveries WHERE id = ? AND webhook_id = ?', input.delivery, hook.id)
  if (!old)
    throw createError({ statusCode: 404, statusMessage: 'No such delivery' })
  return deliver(hook, old.event, old.payload)
})
