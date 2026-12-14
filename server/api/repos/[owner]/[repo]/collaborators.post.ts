import { z } from 'zod'

const body = z.object({ name: z.string().trim().min(1), role: z.enum(['read', 'write', 'maintain', 'admin']) })

/** Gives a user a role in this repo, or changes it. */
export default defineEventHandler(async event => {
  const { repo } = await openRepo(event, 'admin')
  const { name, role } = await readValidatedBody(event, body.parse)
  run('INSERT INTO collaborators (repo_id, user_id, role) VALUES (?, ?, ?) ON CONFLICT DO UPDATE SET role = excluded.role', repo.id, userId(name), role)
  audit(event, 'repo.collaborator', repoTarget(repo), { name, role })
  return { ok: true }
})
