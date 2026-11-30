// The site's settings and the signed-in user, read straight from the request on the server (no API call), and the
// site's theme put on Vuetify before anything renders: the page arrives in its colours.
export default defineNuxtPlugin(nuxtApp => {
  const site = useSite()
  const user = useUser()
  if (import.meta.server) {
    const context = useRequestEvent()?.context
    site.value = { ...context!.site, mail: !!useRuntimeConfig().smtpUrl }
    user.value = context?.user ?? null
  }
  // The person's own theme, or the site's.
  nuxtApp.hook('vuetify:ready', vuetify => applyBrand(vuetify.theme, site.value, user.value?.theme))
})
