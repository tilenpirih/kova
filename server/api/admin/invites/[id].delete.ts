/** Takes an invite back: its link stops working. */
export default defineEventHandler(event => {
  requireAdmin(event)
  const invite = one<{ id: number, email: string }>(`SELECT id, email FROM user_links WHERE id = ? AND kind = 'invite' AND used_at IS NULL`, Number(getRouterParam(event, 'id')))
  if (invite) {
    run('DELETE FROM user_links WHERE id = ?', invite.id)
    audit(event, 'user.invite_revoked', undefined, { email: invite.email })
  }
  return { ok: true }
})
