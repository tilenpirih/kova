import { z } from 'zod'

const body = z.object({
  pattern: z.string().trim().min(1).max(200).regex(/^[^\s~^:?[\\]+$/, { error: () => $t('A branch name, or one with * in it') }),
  pushLevel: z.enum(['none', 'write', 'maintain', 'admin']),
  mergeLevel: z.enum(['write', 'maintain', 'admin']),
  requiredApprovals: z.number().int().min(0).max(20),
  allowForcePush: z.boolean(),
  allowDeletion: z.boolean(),
  requiredChecks: z.array(z.string().trim().min(1).max(100)).max(20).default([]),
})

/** Protects a branch or pattern, or changes how. */
export default defineEventHandler(async event => {
  const { repo } = await openRepo(event, 'maintain')
  const r = await readValidatedBody(event, body.parse)
  run(
    `INSERT INTO protected_branches (repo_id, pattern, push_level, merge_level, required_approvals, allow_force_push, allow_deletion, required_checks)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT (repo_id, pattern) DO UPDATE SET push_level = excluded.push_level, merge_level = excluded.merge_level,
       required_approvals = excluded.required_approvals, allow_force_push = excluded.allow_force_push, allow_deletion = excluded.allow_deletion,
       required_checks = excluded.required_checks`,
    repo.id,
    r.pattern,
    r.pushLevel,
    r.mergeLevel,
    r.requiredApprovals,
    r.allowForcePush ? 1 : 0,
    r.allowDeletion ? 1 : 0,
    JSON.stringify([...new Set(r.requiredChecks)]),
  )
  audit(event, 'repo.protection', repoTarget(repo), { pattern: r.pattern })
  return { ok: true }
})
