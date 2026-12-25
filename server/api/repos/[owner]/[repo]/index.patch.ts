import { z } from 'zod'

const body = z.object({
  description: z.string().trim().max(500).optional(),
  private: z.boolean().optional(),
  // GitHub's rule: lowercase letters, digits and hyphens, up to 35 characters, 20 at most.
  topics: z.array(z.string().trim().toLowerCase().regex(/^[a-z\d][a-z\d-]{0,34}$/, { error: () => t('Topics: letters, digits and hyphens') })).max(20).optional(),
  archived: z.boolean().optional(),
  /** New repositories can start from its files. */
  template: z.boolean().optional(),
  /** How pull requests may merge, the preferred way first; and that their branches go once they have. */
  mergeMethods: z.array(z.enum(MERGE_METHODS)).min(1).transform(methods => [...new Set(methods)]).optional(),
  deleteMerged: z.boolean().optional(),
  /** The branch pages open on, clones check out, and pull requests go into: HEAD. */
  defaultBranch: z.string().min(1).optional(),
})

export default defineEventHandler(async event => {
  const { repo, dir } = await openRepo(event, 'admin')
  const input = await readValidatedBody(event, body.parse)
  if (input.defaultBranch !== undefined) {
    const branch = await openBranch(dir, input.defaultBranch)
    await git(dir, ['symbolic-ref', 'HEAD', `refs/heads/${branch.name}`])
    // Scheduled workflows are the default branch's.
    await refreshSchedules(repo.id, dir)
    audit(event, 'repo.default_branch', repoTarget(repo), { name: branch.name })
  }
  const archivedAt = input.archived === undefined ? repo.archivedAt : input.archived ? (repo.archivedAt ?? now()) : null
  run(
    `UPDATE repos SET description = coalesce(?, description), private = coalesce(?, private), topics = coalesce(?, topics), template = coalesce(?, template),
      merge_methods = coalesce(?, merge_methods), delete_merged = coalesce(?, delete_merged), archived_at = ? WHERE id = ?`,
    input.description ?? null,
    input.private === undefined ? null : Number(input.private),
    input.topics ? [...new Set(input.topics)].join(' ') : null,
    input.template === undefined ? null : Number(input.template),
    input.mergeMethods?.join(' ') ?? null,
    input.deleteMerged === undefined ? null : Number(input.deleteMerged),
    archivedAt,
    repo.id,
  )
  if (input.private !== undefined && input.private !== !!repo.private)
    audit(event, 'repo.visibility', repoTarget(repo), { private: input.private })
  if (input.archived !== undefined && input.archived !== !!repo.archivedAt)
    audit(event, input.archived ? 'repo.archived' : 'repo.unarchived', repoTarget(repo))
  return { ok: true }
})
