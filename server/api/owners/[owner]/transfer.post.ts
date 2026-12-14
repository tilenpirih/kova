import { z } from 'zod'

const body = z.object({
  name: z.string().trim().regex(/^[\w-][\w.-]*$/, { error: () => $t('Letters, digits, - _ and . only') }).max(39),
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
    throw createError({ statusCode: 403, message: $t('You can\'t move organizations into {parent}', { parent: input.parent }) })
  if (!parent && org.parentId)
    throw createError({ statusCode: 400, message: $t('A subgroup stays inside an organization') })
  const name = await moveGroup(useRuntimeConfig().dataDir, org, parent, input.name)
  audit(event, 'org.renamed', { type: 'org', id: org.id, name }, { from: org.name })
  return { name }
})
