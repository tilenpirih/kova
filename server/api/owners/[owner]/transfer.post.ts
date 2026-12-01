import { z } from 'zod'

const body = z.object({
  name: z.string().trim().regex(/^[\w-][\w.-]*$/, 'Letters, digits, - _ and . only').max(39),
  /** The organization it goes into (its whole name); null keeps a top-level one at the top. */
  parent: z.string().nullable(),
})

/**
 * Renames an organization or moves it into another, its subgroups and repos along (their folders move): for owners of
 * both. ponytail: a subgroup doesn't become a top-level organization again (who'd own it); make one and move the repos.
 */
export default defineEventHandler(async event => {
  const org = openOwner(event)
  const user = requireOrgOwner(event, org)
  const input = await readValidatedBody(event, body.parse)
  const parent = (input.parent && findOwner(input.parent)) || null
  if (input.parent && (parent?.kind !== 'org' || (!user.isAdmin && orgRole(parent.id, user.id) !== 'owner')))
    throw createError({ statusCode: 403, statusMessage: `You can't move organizations into ${input.parent}` })
  if (!parent && org.parentId)
    throw createError({ statusCode: 400, statusMessage: 'A subgroup stays inside an organization' })
  return { name: await moveGroup(useRuntimeConfig(event).dataDir, org, parent, input.name) }
})
