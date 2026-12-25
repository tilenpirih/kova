/** Whether this session may change how you sign in: a 403 if it takes your password first (before a link does it). */
export default defineEventHandler(event => {
  requireConfirmed(event)
  return { ok: true }
})
