import { z } from 'zod'

const body = z.object({
  description: z.string().trim().max(500).optional(),
  private: z.boolean().optional(),
})

export default defineEventHandler(async event => {
  const { repo } = await openRepo(event, 'admin')
  const input = await readValidatedBody(event, body.parse)
  run('UPDATE repos SET description = coalesce(?, description), private = coalesce(?, private) WHERE id = ?', input.description ?? null, input.private === undefined ? null : Number(input.private), repo.id)
  return { ok: true }
})
