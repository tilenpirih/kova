import type { WebhookDelivery } from '#shared/types/git'

/** A webhook's last 50 deliveries, newest first, with what was sent and what came back. */
export default defineEventHandler(async (event): Promise<WebhookDelivery[]> => {
  const { repo } = await openRepo(event, 'maintain')
  const hook = one<{ id: number }>('SELECT id FROM webhooks WHERE id = ? AND repo_id = ?', Number(getRouterParam(event, 'id')), repo.id)
  if (!hook)
    throw createError({ statusCode: 404, statusMessage: 'No such webhook' })
  return all<WebhookDelivery>(
    `SELECT id, guid, event, payload, status, response, duration_ms AS durationMs, created_at AS createdAt
     FROM webhook_deliveries WHERE webhook_id = ? ORDER BY id DESC`,
    hook.id,
  )
})
