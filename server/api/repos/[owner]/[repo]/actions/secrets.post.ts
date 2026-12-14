import { z } from 'zod'

const body = z.object({
  // GitHub's rule: letters, digits and _, not starting with a digit or GITHUB_.
  name: z.string().trim().toUpperCase().regex(/^[A-Z_][A-Z0-9_]*$/, { error: () => $t('Letters, digits and _, not starting with a digit') }).max(100).refine(n => !/^(?:GITHUB|GITEA|FORGEJO)_/.test(n), { error: () => $t('GITHUB_, GITEA_ and FORGEJO_ are taken') }),
  value: z.string().max(64 * 1024),
  secret: z.boolean(),
})

/** Adds or replaces a secret (secrets.NAME in workflows) or variable (vars.NAME). */
export default defineEventHandler(async event => {
  const { repo } = await openRepo(event, 'maintain')
  const input = await readValidatedBody(event, body.parse)
  run(
    'INSERT INTO action_secrets (repo_id, name, value, secret, updated_at) VALUES (?, ?, ?, ?, ?) ON CONFLICT (repo_id, secret, name) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at',
    repo.id,
    input.name,
    input.value,
    Number(input.secret),
    now(),
  )
  audit(event, input.secret ? 'repo.secret_set' : 'repo.variable_set', repoTarget(repo), { name: input.name })
  return { name: input.name }
})
