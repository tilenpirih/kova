import { z } from 'zod'

const body = z.object({
  name: z.string().trim().regex(/^[\w-][\w.-]*$/, { error: () => t('Letters, digits, - _ and . only') }).max(39),
  fullName: z.string().trim().max(100).default(''),
  description: z.string().trim().max(500).default(''),
  /** A subgroup of this organization (its whole name), for its owners. */
  parent: z.string().optional(),
})

/** A new organization, with its creator as owner; or a subgroup, whose owners are its parent's. */
export default defineEventHandler(async event => {
  const user = requireUser(event)
  const input = await readValidatedBody(event, body.parse)
  const parent = input.parent ? findOwner(input.parent) : undefined
  if (input.parent && (parent?.kind !== 'org' || (!user.isAdmin && orgRole(parent.id, user.id) !== 'owner')))
    throw createError({ statusCode: 403, message: t('Only the owners of {parent} make subgroups in it', { parent: input.parent }) })
  const name = parent ? `${parent.name}/${input.name}` : input.name
  const id = transaction(() => {
    if (parent)
      assertGroupName(parent, input.name)
    else
      assertFreeName(input.name)
    const id = insert(`INSERT INTO users (kind, name, full_name, description, parent_id) VALUES ('org', ?, ?, ?, ?)`, name, input.fullName, input.description, parent?.id ?? null)
    if (!parent)
      run(`INSERT INTO org_members (org_id, user_id, role) VALUES (?, ?, 'owner')`, id, user.id)
    return id
  })
  audit(event, 'org.created', { type: 'org', id, name })
  return { name }
})
