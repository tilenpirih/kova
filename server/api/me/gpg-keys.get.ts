/** Your GPG keys, newest first. `expiresAt`: when the last of its signing keys does; null: never. */
export default defineEventHandler(event => {
  const user = requireUser(event)
  return all<{ id: number, name: string, fingerprint: string, createdAt: string, expiresAt: string | null }>(
    `SELECT k.id, k.name, k.fingerprint, k.created_at AS createdAt,
       (SELECT CASE WHEN count(valid_until) = count(*) THEN strftime('%Y-%m-%dT%H:%M:%SZ', max(valid_until), 'unixepoch') END FROM gpg_signing_keys WHERE gpg_key = k.id) AS expiresAt
     FROM gpg_keys k WHERE k.user_id = ? ORDER BY k.id DESC`,
    user.id,
  )
})
