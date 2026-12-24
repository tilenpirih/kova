import { z } from 'zod'

const body = importSource.extend({
  /** Where they go: you, or an organization you're in. */
  owner: z.string().min(1),
  /** owner/name there, each to a repo of the same name. */
  repos: z.array(z.string().min(1).max(300)).min(1).max(500),
  issues: z.boolean().default(true),
  releases: z.boolean().default(true),
  wiki: z.boolean().default(true),
})

/** Starts migrations from another server, one per repo; they run in the background (GET /api/imports says how). */
export default defineEventHandler(async event => {
  const user = requireUser(event)
  const { owner, repos, issues, releases, wiki, ...source } = await readValidatedBody(event, body.parse)
  const target = creatableOwner(user, owner)
  await assertReachable(user, source.url)
  // A refused token now, not once per repo later.
  await openForge({ ...source, internal: user.isAdmin }).me().catch((error: Error) => {
    throw createError({ statusCode: 400, message: error.message })
  })
  return { ids: queueImports(user, target, source, [...new Set(repos)], { issues, releases, wiki }) }
})
