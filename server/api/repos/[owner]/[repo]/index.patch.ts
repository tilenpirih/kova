import { z } from 'zod'

const body = z.object({
  description: z.string().trim().max(500).optional(),
  private: z.boolean().optional(),
  // GitHub's rule: lowercase letters, digits and hyphens, up to 35 characters, 20 at most.
  topics: z.array(z.string().trim().toLowerCase().regex(/^[a-z\d][a-z\d-]{0,34}$/, { error: () => $t('Topics: letters, digits and hyphens') })).max(20).optional(),
  archived: z.boolean().optional(),
})

export default defineEventHandler(async event => {
  const { repo } = await openRepo(event, 'admin')
  const input = await readValidatedBody(event, body.parse)
  const archivedAt = input.archived === undefined ? repo.archivedAt : input.archived ? (repo.archivedAt ?? now()) : null
  run(
    'UPDATE repos SET description = coalesce(?, description), private = coalesce(?, private), topics = coalesce(?, topics), archived_at = ? WHERE id = ?',
    input.description ?? null,
    input.private === undefined ? null : Number(input.private),
    input.topics ? [...new Set(input.topics)].join(' ') : null,
    archivedAt,
    repo.id,
  )
  if (input.private !== undefined && input.private !== !!repo.private)
    audit(event, 'repo.visibility', repoTarget(repo), { private: input.private })
  if (input.archived !== undefined && input.archived !== !!repo.archivedAt)
    audit(event, input.archived ? 'repo.archived' : 'repo.unarchived', repoTarget(repo))
  return { ok: true }
})
