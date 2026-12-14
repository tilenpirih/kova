// The site's settings and the signed-in user, read straight from the request on the server (no API call), and the
// site's theme put on Vuetify before anything renders: the page arrives in its colours.
export default defineNuxtPlugin(async nuxtApp => {
  const site = useSite()
  const user = useUser()
  // The person's own theme, or the site's: generated here on the server and handed over in the payload, so the browser
  // paints the same colours without Material's colour library (~20 KB brotli'd) in every page's first download.
  const brand = useState<Record<'light' | 'dark', Record<string, string>>>('brand')
  if (import.meta.server) {
    const context = useRequestEvent()?.context
    site.value = { ...context!.site, mail: !!useRuntimeConfig().smtpUrl }
    user.value = context?.user ?? null
    // Imported here, not at the top: a static import keeps the library in the browser's bundle, unused or not.
    const { brandColors } = await import('~/utils/theme')
    brand.value = brandColors(site.value, user.value?.theme)
    // Their language from their profile, whichever device this is (the cookie follows it).
    if (user.value?.locale && user.value.locale !== nuxtApp.$i18n.locale.value)
      await nuxtApp.$i18n.setLocale(user.value.locale as typeof nuxtApp.$i18n.locale.value)
  }
  nuxtApp.hook('vuetify:ready', vuetify => {
    for (const mode of ['light', 'dark'] as const)
      Object.assign(vuetify.theme.themes.value[mode]!.colors, brand.value[mode])
  })
})
