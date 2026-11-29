import { z } from 'zod'

const body = z.object({ name: z.string().trim().min(1), role: z.enum(['owner', 'member']) })

/** Adds a user to the organization, or changes their role. */
export default defineEventHandler(async event => {
  const org = openOwner(event)
  requireOrgOwner(event, org)
  const { name, role } = await readValidatedBody(event, body.parse)
  const member = one<{ id: number }>(`SELECT id FROM users WHERE kind = 'user' AND name = ?`, name)
  if (!member)
    throw createError({ statusCode: 404, statusMessage: `No user ${name}` })
  run('INSERT INTO org_members (org_id, user_id, role) VALUES (?, ?, ?) ON CONFLICT DO UPDATE SET role = excluded.role', org.id, member.id, role)
  return { ok: true }
})
