/** Forgets a runner: it can't take jobs any more (to come back it registers again). */
export default defineEventHandler(event => {
  requireAdmin(event)
  const runner = one<{ id: number, name: string }>('SELECT id, name FROM action_runners WHERE id = ?', Number(getRouterParam(event, 'id')))
  if (runner) {
    run('DELETE FROM action_runners WHERE id = ?', runner.id)
    audit(event, 'runner.removed', { type: 'runner', id: runner.id, name: runner.name })
  }
  return { ok: true }
})
