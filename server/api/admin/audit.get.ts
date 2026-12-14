import { z } from 'zod'

const query = z.object({
  /** Who did it, by name (also failed sign-ins typed with that name). */
  actor: z.string().trim().max(200).optional(),
  /** A kind (auth, user, repo, org, site, runner) or one action (repo.deleted). */
  action: z.string().regex(/^[a-z_]+(?:\.[a-z_]+)?$/).optional(),
  /** Part of what it was done to: acme/website, alice. */
  target: z.string().trim().max(200).optional(),
  page: z.coerce.number().int().min(1).default(1),
})

/** Site administration → Audit log: everything, newest first, 50 a page. */
export default defineEventHandler(async event => {
  requireAdmin(event)
  const q = await getValidatedQuery(event, query.parse)
  const where = ['1']
  const params: string[] = []
  if (q.actor) {
    where.push(`(actor_name = ? OR (actor_id IS NULL AND json_extract(details, '$.login') = ?))`)
    params.push(q.actor, q.actor)
  }
  if (q.action) {
    where.push(q.action.includes('.') ? 'action = ?' : `action LIKE ? ESCAPE '\\'`)
    params.push(q.action.includes('.') ? q.action : `${q.action.replace(/_/g, '\\_')}.%`)
  }
  if (q.target) {
    where.push(`target_name LIKE ? ESCAPE '\\'`)
    params.push(`%${q.target.replace(/[\\%_]/g, c => `\\${c}`)}%`)
  }
  return auditPage(where.join(' AND '), params, q.page)
})
