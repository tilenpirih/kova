export default defineEventHandler(event => {
  const user = requireUser(event)
  run('DELETE FROM tokens WHERE id = ? AND user_id = ?', Number(getRouterParam(event, 'id')), user.id)
  return { ok: true }
})
