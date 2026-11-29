/** Your SSH keys, newest first. */
export default defineEventHandler(event => {
  const user = requireUser(event)
  return all<{ id: number, name: string, type: string, fingerprint: string, createdAt: string, lastUsedAt: string | null }>(
    `SELECT id, name, substr(public_key, 1, instr(public_key, ' ') - 1) AS type, fingerprint, created_at AS createdAt, last_used_at AS lastUsedAt
     FROM ssh_keys WHERE user_id = ? ORDER BY id DESC`,
    user.id,
  )
})
