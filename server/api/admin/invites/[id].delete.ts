/** Takes an invite back: its link stops working. */
export default defineEventHandler(event => {
  requireAdmin(event)
  run(`DELETE FROM user_links WHERE id = ? AND kind = 'invite' AND used_at IS NULL`, Number(getRouterParam(event, 'id')))
  return { ok: true }
})
