/** Forgets a runner: it can't take jobs any more (to come back it registers again). */
export default defineEventHandler(event => {
  requireAdmin(event)
  run('DELETE FROM action_runners WHERE id = ?', Number(getRouterParam(event, 'id')))
  return { ok: true }
})
