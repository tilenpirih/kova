/** Signs out one device (`id`), or every other one (`id` = others). */
export default defineEventHandler(event => {
  const user = requireUser(event)
  const id = getRouterParam(event, 'id')
  if (id === 'others')
    run('DELETE FROM sessions WHERE user_id = ? AND rowid != ?', user.id, event.context.sessionId ?? 0)
  else
    run('DELETE FROM sessions WHERE user_id = ? AND rowid = ?', user.id, Number(id))
  return { ok: true }
})
