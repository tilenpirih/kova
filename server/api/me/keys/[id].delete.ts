/** Removes one of your SSH keys. */
export default defineEventHandler(event => {
  const user = requireUser(event)
  run('DELETE FROM ssh_keys WHERE id = ? AND user_id = ?', Number(getRouterParam(event, 'id')), user.id)
  return { ok: true }
})
