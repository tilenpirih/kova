/** Back to the built-in icon. */
export default defineEventHandler(event => {
  requireAdmin(event)
  return saveSite({ logo: '' })
})
