export default defineEventHandler(event => {
  const user = requireUser(event)
  const token = one<{ id: number, name: string }>('SELECT id, name FROM tokens WHERE id = ? AND user_id = ?', Number(getRouterParam(event, 'id')), user.id)
  if (token) {
    run('DELETE FROM tokens WHERE id = ?', token.id)
    audit(event, 'auth.token_deleted', userTarget(user), { name: token.name })
  }
  return { ok: true }
})
