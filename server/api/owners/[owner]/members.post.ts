import { z } from 'zod'

const body = z.object({ name: z.string().trim().min(1), role: z.enum(['owner', 'member']) })

/** Adds a user to the organization, or changes their role. */
export default defineEventHandler(async event => {
  const org = openOwner(event)
  requireOrgOwner(event, org)
  const { name, role } = await readValidatedBody(event, body.parse)
  const member = one<{ id: number }>(`SELECT id FROM users WHERE kind = 'user' AND name = ?`, name)
  if (!member)
    throw createError({ statusCode: 404, message: t('No user {name}', { name }) })
  transaction(() => {
    run('INSERT INTO org_members (org_id, user_id, role) VALUES (?, ?, ?) ON CONFLICT DO UPDATE SET role = excluded.role', org.id, member.id, role)
    // The last owner can't step down to member any more than they can leave (members/[name].delete.ts).
    if (!org.parentId && !one(`SELECT 1 FROM org_members WHERE org_id = ? AND role = 'owner'`, org.id))
      throw createError({ statusCode: 400, message: t('An organization needs an owner: make someone else owner first') })
  })
  audit(event, 'org.member', { type: 'org', id: org.id, name: org.name }, { name, role })
  return { ok: true }
})
