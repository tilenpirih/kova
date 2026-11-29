import { mkdir } from 'node:fs/promises'
import { dirname } from 'node:path'
import { z } from 'zod'

const body = z.object({
  owner: z.string().min(1),
  name: z.string().trim().regex(/^[\w-][\w.-]*$/, 'Letters, digits, - _ and . only').max(100).refine(n => !n.toLowerCase().endsWith('.git'), 'Leave out .git'),
  description: z.string().trim().max(500).default(''),
  private: z.boolean().default(false),
  readme: z.boolean().default(true),
})

/** A new repository under the user or one of their organizations, optionally with a first commit (a README). */
export default defineEventHandler(async event => {
  const user = requireUser(event)
  const input = await readValidatedBody(event, body.parse)
  const owner = one<{ id: number, name: string, kind: 'user' | 'org' }>('SELECT id, name, kind FROM users WHERE name = ?', input.owner)
  const allowed = owner && (owner.id === user.id || user.isAdmin || (owner.kind === 'org' && orgRole(owner.id, user.id)))
  if (!allowed)
    throw createError({ statusCode: 403, statusMessage: `You can't create repositories for ${input.owner}` })
  if (findRepo(owner.name, input.name))
    throw createError({ statusCode: 409, statusMessage: `${owner.name}/${input.name} exists` })

  const dir = repoDir(useRuntimeConfig(event).dataDir, owner.name, input.name)!
  await mkdir(dirname(dir), { recursive: true })
  await gitInit(dir)
  const id = insert('INSERT INTO repos (owner_id, name, description, private) VALUES (?, ?, ?, ?)', owner.id, input.name, input.description, input.private ? 1 : 0)
  if (input.readme) {
    const readme = `# ${input.name}\n${input.description ? `\n${input.description}\n` : ''}`
    await commitFirstFile(dir, 'README.md', readme, { name: user.fullName || user.name, email: user.email })
    run('UPDATE repos SET pushed_at = ? WHERE id = ?', now(), id)
  }
  return { owner: owner.name, name: input.name }
})
