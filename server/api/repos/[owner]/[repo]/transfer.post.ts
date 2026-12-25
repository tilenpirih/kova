import { mkdir, rename } from 'node:fs/promises'
import { dirname } from 'node:path'
import { z } from 'zod'

const body = z.object({
  owner: z.string().min(1),
  name: z.string().trim().regex(/^[\w-][\w.-]*$/, { error: () => t('Letters, digits, - _ and . only') }).max(100).refine(n => !n.toLowerCase().endsWith('.git'), { error: () => t('Leave out .git') }).refine(n => !n.toLowerCase().endsWith('.wiki'), { error: () => t('Names ending in .wiki are the wikis\' own') }),
})

/**
 * Renames a repo or moves it to another owner (you, or an organization you're in): the folder moves with it. Issues,
 * uploads and settings hang off the repo's id and come along. The old address keeps leading to it (addRedirect).
 */
export default defineEventHandler(async event => {
  const user = requireUser(event)
  const { repo, dir } = await openRepo(event, 'admin')
  const input = await readValidatedBody(event, body.parse)
  const owner = one<{ id: number, name: string, kind: 'user' | 'org' }>('SELECT id, name, kind FROM users WHERE name = ?', input.owner)
  const allowed = owner && (owner.id === repo.ownerId || owner.id === user.id || user.isAdmin || (owner.kind === 'org' && orgRole(owner.id, user.id)))
  if (!allowed)
    throw createError({ statusCode: 403, message: t('You can\'t move repositories to {owner}', { owner: input.owner }) })
  const existing = findRepo(owner.name, input.name)
  if (existing && existing.id !== repo.id)
    throw createError({ statusCode: 409, message: t('{name}/{name2} exists', { name: owner.name, name2: input.name }) })
  assertRepoName(owner, input.name)

  const target = repoDir(useRuntimeConfig().dataDir, owner.name, input.name)!
  // The wiki, if it has one, moves along.
  const wiki = wikiDir(repo)
  const folders = target === dir ? [] : [[dir, target], ...await isRepo(wiki) ? [[wiki, wikiDir({ owner: owner.name, name: input.name })]] : []] as [from: string, to: string][]
  const moved: typeof folders = []
  try {
    if (folders.length)
      await mkdir(dirname(target), { recursive: true })
    for (const [from, to] of folders) {
      await rename(from, to)
      moved.push([from, to])
    }
    transaction(() => {
      run('UPDATE repos SET owner_id = ?, name = ? WHERE id = ?', owner.id, input.name, repo.id)
      addRedirect(repo.id, repo, { owner: owner.name, name: input.name })
      // The old organization's teams don't follow it, unless it stays below theirs (into a subgroup of it).
      if (owner.id !== repo.ownerId) {
        run('DELETE FROM team_repos WHERE repo_id = ? AND team_id NOT IN (SELECT t.id FROM teams t JOIN org_tree g ON g.ancestor_id = t.org_id WHERE g.org_id = ?)', repo.id, owner.id)
        keepAdmin(user, owner, repo.id)
      }
    })
  }
  catch (error) {
    for (const [from, to] of moved)
      await rename(to, from)
    throw folderTaken(error)
  }
  audit(event, owner.id !== repo.ownerId ? 'repo.transferred' : 'repo.renamed', { type: 'repo', id: repo.id, name: `${owner.name}/${input.name}` }, { from: `${repo.owner}/${repo.name}` })
  return { owner: owner.name, name: input.name }
})
