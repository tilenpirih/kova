/** Removes one of your GPG keys: commits signed with it no longer show as verified. */
export default defineEventHandler(event => {
  const user = requireUser(event)
  const key = one<{ id: number, name: string, fingerprint: string }>('SELECT id, name, fingerprint FROM gpg_keys WHERE id = ? AND user_id = ?', Number(getRouterParam(event, 'id')), user.id)
  if (key) {
    run('DELETE FROM gpg_keys WHERE id = ?', key.id)
    audit(event, 'auth.gpg_key_removed', userTarget(user), { name: key.name, fingerprint: key.fingerprint })
  }
  return { ok: true }
})
