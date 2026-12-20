// The site's settings and the signed-in user, read straight from the request on the server (no API call), and the
// site's theme worked out before anything renders (plugins/theme.ts puts it on): the page arrives in its colours.
export default defineNuxtPlugin({
  name: 'site',
  async setup() {
    const site = useSite()
    const user = useUser()
    // The person's own theme, or the site's: generated here on the server and handed over in the payload, so the
    // browser paints the same colours without Material's colour library (~20 KB brotli'd) in every page's first download.
    const brand = useState<Record<'light' | 'dark', Record<string, string>>>('brand')
    if (import.meta.server) {
      const context = useRequestEvent()?.context
      site.value = { ...context!.site, mail: !!useRuntimeConfig().smtpUrl }
      user.value = context?.user ?? null
      // Imported here, not at the top: a static import keeps the library in the browser's bundle, unused or not.
      const { brandColors } = await import('~/utils/theme')
      brand.value = brandColors(site.value, user.value?.theme)
    }
  },
})
