/** A new registration token: the old one stops working for new runners (registered ones keep theirs). */
export default defineEventHandler(event => {
  requireAdmin(event)
  audit(event, 'runner.token_renewed', { type: 'site' })
  return { token: runnerRegistrationToken(true) }
})
