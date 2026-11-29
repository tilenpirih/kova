import type { H3Event } from 'h3'

export interface OwnerRow { id: number, kind: 'user' | 'org', name: string, fullName: string, description: string, createdAt: string }

/** The user or organization named by the route's :owner, or a 404. */
export function openOwner(event: H3Event) {
  const owner = one<OwnerRow>(
    'SELECT id, kind, name, full_name AS fullName, description, created_at AS createdAt FROM users WHERE name = ?',
    getRouterParam(event, 'owner') ?? '',
  )
  if (!owner)
    throw createError({ statusCode: 404, statusMessage: 'No such user or organization' })
  return owner
}

/** Throws unless the signed-in user may manage the organization: its owners and site admins. */
export function requireOrgOwner(event: H3Event, org: OwnerRow) {
  const user = requireUser(event)
  if (org.kind !== 'org' || (!user.isAdmin && orgRole(org.id, user.id) !== 'owner'))
    throw createError({ statusCode: 403, statusMessage: 'Only the organization\'s owners can do this' })
  return user
}
