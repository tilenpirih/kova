/** A new registration token: the old one stops working for new runners (registered ones keep theirs). */
export default defineEventHandler(event => {
  requireAdmin(event)
  return { token: runnerRegistrationToken(true) }
})
