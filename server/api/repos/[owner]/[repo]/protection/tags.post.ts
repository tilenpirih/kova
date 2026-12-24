import { z } from 'zod'

defineRouteMeta({
  openAPI: {
    tags: [
      'Repositories',
    ],
    summary: 'Protect tags by name or pattern (v*)',
  },
})

const body = z.object({
  pattern: z.string().trim().min(1).max(200).regex(/^[^\s~^:?[\\]+$/, { error: () => t('A tag\'s name, or one with * in it') }),
  level: z.enum(['none', 'maintain', 'admin']),
})

/** Protects a tag or pattern, or changes who may still make them. */
export default defineEventHandler(async event => {
  const { repo } = await openRepo(event, 'maintain')
  const { pattern, level } = await readValidatedBody(event, body.parse)
  run('INSERT INTO protected_tags (repo_id, pattern, level) VALUES (?, ?, ?) ON CONFLICT (repo_id, pattern) DO UPDATE SET level = excluded.level', repo.id, pattern, level)
  audit(event, 'repo.protection', repoTarget(repo), { pattern, tag: true })
  return { ok: true }
})
