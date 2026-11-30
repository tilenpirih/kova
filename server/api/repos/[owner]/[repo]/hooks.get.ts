import type { Webhook } from '#shared/types/git'

/** The repo's webhooks, each with its last delivery's status. */
export default defineEventHandler(async (event): Promise<Webhook[]> => {
  const { repo } = await openRepo(event, 'maintain')
  return all<{ id: number, url: string, secret: string, events: string, format: string, active: number, lastStatus: number | null, delivered: number }>(
    `SELECT w.id, w.url, w.secret, w.events, w.format, w.active, d.status AS lastStatus, d.id IS NOT NULL AS delivered
     FROM webhooks w LEFT JOIN webhook_deliveries d ON d.id = (SELECT max(id) FROM webhook_deliveries WHERE webhook_id = w.id)
     WHERE w.repo_id = ? ORDER BY w.id`,
    repo.id,
  ).map(h => ({ id: h.id, url: h.url, format: h.format, signed: !!h.secret, events: h.events.split(' '), active: !!h.active, ...(h.delivered && { lastStatus: h.lastStatus }) }))
})
