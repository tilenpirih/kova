/** Back to initials. */
export default defineEventHandler(event => {
  const user = requireUser(event)
  run('UPDATE users SET avatar = NULL WHERE id = ?', user.id)
  return { ok: true }
})
