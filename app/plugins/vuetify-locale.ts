import type { LocaleMessages } from 'vuetify'

// Vuetify's own labels ("Close", "No data available") in the page's language: a chunk per language, which only its
// pages fetch. English is Vuetify's built-in. Before vuetify-nuxt-module's plugin (order 25) creates Vuetify.
const packs: Record<string, () => Promise<{ default: LocaleMessages }>> = {
  sl: () => import('vuetify/lib/locale/sl.js'),
}

export default defineNuxtPlugin(nuxtApp => {
  const code = useI18n().locale.value
  nuxtApp.hook('vuetify:configuration', async ({ vuetifyOptions }) => {
    const pack = await packs[code]?.()
    vuetifyOptions.locale = { ...vuetifyOptions.locale, locale: code, fallback: 'en', messages: pack ? { [code]: pack.default } : {} }
  })
})
