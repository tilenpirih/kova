import { z } from 'zod'

// CI secrets (secrets.NAME: their values never come back) and variables (vars.NAME), a repo's or an organization's.
// A job gets its repo's and those of the organizations it's in, the nearest one's first (jobSecrets).

const TABLES = { repo: ['action_secrets', 'repo_id'], org: ['org_secrets', 'org_id'] } as const
type Holder = keyof typeof TABLES

export const secretBody = z.object({
  // GitHub's rule: letters, digits and _, not starting with a digit or GITHUB_.
  name: z.string().trim().toUpperCase().regex(/^[A-Z_][A-Z0-9_]*$/, { error: () => t('Letters, digits and _, not starting with a digit') }).max(100).refine(n => !/^(?:GITHUB|GITEA|FORGEJO)_/.test(n), { error: () => t('GITHUB_, GITEA_ and FORGEJO_ are taken') }),
  value: z.string().max(64 * 1024),
  secret: z.boolean(),
})

export function listSecrets(holder: Holder, id: number) {
  const [table, column] = TABLES[holder]
  const rows = all<{ name: string, value: string, secret: number, updatedAt: string }>(`SELECT name, value, secret, updated_at AS updatedAt FROM ${table} WHERE ${column} = ? ORDER BY name`, id)
  return {
    secrets: rows.filter(r => r.secret).map(r => ({ name: r.name, updatedAt: r.updatedAt })),
    variables: rows.filter(r => !r.secret).map(r => ({ name: r.name, value: r.value, updatedAt: r.updatedAt })),
  }
}

/** Adds one, or replaces the one of that name. */
export function saveSecret(holder: Holder, id: number, { name, value, secret }: z.infer<typeof secretBody>) {
  const [table, column] = TABLES[holder]
  run(
    `INSERT INTO ${table} (${column}, name, value, secret, updated_at) VALUES (?, ?, ?, ?, ?) ON CONFLICT (${column}, secret, name) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
    id,
    name,
    value,
    Number(secret),
    now(),
  )
}

/** Whether there was one to remove. */
export function removeSecret(holder: Holder, id: number, name: string, secret: boolean) {
  const [table, column] = TABLES[holder]
  return run(`DELETE FROM ${table} WHERE ${column} = ? AND name = ? AND secret = ?`, id, name, Number(secret)).changes > 0
}

/** Every secret, or every variable, a repo's jobs get, by name. */
export function jobSecrets(repoId: number, secret: boolean): Record<string, string> {
  // Farthest first, so a nearer one of the same name takes its place: an organization's path is longer the deeper it is.
  const rows = all<{ name: string, value: string }>(
    `SELECT s.name, s.value FROM repos r JOIN org_tree t ON t.org_id = r.owner_id JOIN users a ON a.id = t.ancestor_id JOIN org_secrets s ON s.org_id = t.ancestor_id
     WHERE r.id = ? AND s.secret = ? ORDER BY length(a.name)`,
    repoId,
    Number(secret),
  )
  const own = all<{ name: string, value: string }>('SELECT name, value FROM action_secrets WHERE repo_id = ? AND secret = ?', repoId, Number(secret))
  return Object.fromEntries([...rows, ...own].map(s => [s.name, s.value]))
}
