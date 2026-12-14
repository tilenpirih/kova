/** Back to the built-in icon. */
export default defineEventHandler(event => {
  requireAdmin(event)
  audit(event, 'site.logo', { type: 'site' }, { removed: true })
  return saveSite({ logo: '' })
})
