/** Starts adding a passkey: what the browser hands the device. */
export default defineEventHandler(event => {
  const user = requireConfirmed(event)
  rateLimit(event, `passkey-add:${user.id}`, 20, 15)
  return registrationOptions(event, user)
})
