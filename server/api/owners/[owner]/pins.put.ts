import { z } from 'zod'

const body = z.object({ repos: z.array(z.string()).max(6) })

/** The repos pinned to a user's or organization's page, in order (owner/name each, six at most). */
export default defineEventHandler(async event => {
  const owner = openOwner(event)
  const user = requireUser(event)
  if (user.id !== owner.id && !user.isAdmin && !(owner.kind === 'org' && orgRole(owner.id, user.id) === 'owner'))
    throw createError({ statusCode: 403, message: $t('Only they, or the organization\'s owners, pin repositories here') })
  const { repos } = await readValidatedBody(event, body.parse)
  // Only repos the one pinning can see; the owner part may be a subgroup (split at the last /).
  const ids = repos.map(full => {
    const at = full.lastIndexOf('/')
    const repo = findRepo(full.slice(0, at), full.slice(at + 1))
    if (!repo || !accessTo(repo, user))
      throw createError({ statusCode: 404, message: $t('No repository {full}', { full }) })
    return repo.id
  })
  transaction(() => {
    run('DELETE FROM pins WHERE owner_id = ?', owner.id)
    ids.forEach((id, i) => run('INSERT OR IGNORE INTO pins (owner_id, repo_id, position) VALUES (?, ?, ?)', owner.id, id, i))
  })
  return { ok: true }
})
