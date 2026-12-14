import { z } from 'zod'

const body = z.object({ baseRole: z.enum(['none', 'read', 'write']) })

/**
 * An organization's base role: what every member may do in all its repos (write until migration 26). With none or
 * read, teams and collaborators give more. For its owners.
 */
export default defineEventHandler(async event => {
  const org = openOwner(event)
  requireOrgOwner(event, org)
  const { baseRole } = await readValidatedBody(event, body.parse)
  run('UPDATE users SET base_role = ? WHERE id = ?', baseRole, org.id)
  audit(event, 'org.base_role', { type: 'org', id: org.id, name: org.name }, { role: baseRole })
  return { ok: true }
})
