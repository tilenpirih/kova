/** Settings → Security: your own security log, what you did and what was done to your account (sign-ins, failed ones). */
export default defineEventHandler(async event => {
  const user = requireUser(event)
  return auditPage(user, `(actor_id = ? OR (target_type = 'user' AND target_id = ?))`, [user.id, user.id], whole(getQuery(event).page, 1))
})
