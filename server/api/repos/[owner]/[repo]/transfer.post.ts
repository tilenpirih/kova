import { mkdir, rename } from 'node:fs/promises'
import { dirname } from 'node:path'
import { z } from 'zod'

const body = z.object({
  owner: z.string().min(1),
  name: z.string().trim().regex(/^[\w-][\w.-]*$/, 'Letters, digits, - _ and . only').max(100).refine(n => !n.toLowerCase().endsWith('.git'), 'Leave out .git'),
})

/**
 * Renames a repo or moves it to another owner (you, or an organization you're in): the folder moves with it. Issues,
 * uploads and settings hang off the repo's id and come along. ponytail: old URLs aren't redirected.
 */
export default defineEventHandler(async event => {
  const user = requireUser(event)
  const { repo, dir } = await openRepo(event, 'admin')
  const input = await readValidatedBody(event, body.parse)
  const owner = one<{ id: number, name: string, kind: 'user' | 'org' }>('SELECT id, name, kind FROM users WHERE name = ?', input.owner)
  const allowed = owner && (owner.id === repo.ownerId || owner.id === user.id || user.isAdmin || (owner.kind === 'org' && orgRole(owner.id, user.id)))
  if (!allowed)
    throw createError({ statusCode: 403, statusMessage: `You can't move repositories to ${input.owner}` })
  const existing = findRepo(owner.name, input.name)
  if (existing && existing.id !== repo.id)
    throw createError({ statusCode: 409, statusMessage: `${owner.name}/${input.name} exists` })

  const target = repoDir(useRuntimeConfig(event).dataDir, owner.name, input.name)!
  if (target !== dir) {
    await mkdir(dirname(target), { recursive: true })
    await rename(dir, target)
  }
  try {
    run('UPDATE repos SET owner_id = ?, name = ? WHERE id = ?', owner.id, input.name, repo.id)
  }
  catch (error) {
    if (target !== dir)
      await rename(target, dir)
    throw error
  }
  return { owner: owner.name, name: input.name }
})
