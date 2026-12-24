// The site's settings and the signed-in user, read straight from the request on the server (no API call), and the
// site's theme put on Vuetify before anything renders: the page arrives in its colours.
//
// "As the device" is rendered in the scheme its last visit had, light on a first one, and hydration can't change it: the
// other scheme's colours go along under a media query, so a page is right from its first paint. The browser drops them
// once the theme itself has switched (color-scheme.client.ts).
export default defineNuxtPlugin(async nuxtApp => {
  const site = useSite()
  const user = useUser()
  // The person's own theme, or the site's: generated here on the server and handed over in the payload, so the browser
  // paints the same colours without Material's colour library (~20 KB brotli'd) in every page's first download.
  const brand = useState<Record<'light' | 'dark', Record<string, string>>>('brand')
  if (import.meta.server) {
    const context = useRequestEvent()?.context
    site.value = { ...context!.site, mail: !!useRuntimeConfig().smtpUrl }
    user.value = context?.user ?? context?.halfUser ?? null
    // Imported here, not at the top: a static import keeps the library in the browser's bundle, unused or not.
    const { brandColors } = await import('~/utils/theme')
    brand.value = brandColors(site.value, user.value?.theme)
  }
  const otherScheme = ref('')
  if (import.meta.server)
    useHead({ style: () => otherScheme.value ? [{ id: 'device-scheme', innerHTML: otherScheme.value }] : [] })
  const asDevice = import.meta.server && (useCookie('scheme').value ?? 'system') === 'system'
  nuxtApp.hook('vuetify:ready', vuetify => {
    for (const mode of ['light', 'dark'] as const)
      Object.assign(vuetify.theme.themes.value[mode]!.colors, brand.value[mode])
    if (asDevice) {
      const [now, then] = vuetify.theme.global.name.value === 'dark' ? ['dark', 'light'] : ['light', 'dark']
      const colors = vuetify.theme.styles.value.match(new RegExp(`\\.v-theme--${then} (\\{[^}]*\\})`))?.[1]
      if (colors)
        otherScheme.value = `@media (prefers-color-scheme:${then}){:root,.v-theme--${now}${colors}}`
    }
  })
})
