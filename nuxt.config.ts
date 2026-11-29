// https://nuxt.com/docs/api/configuration/nuxt-config
import vuetifyConfig from './vuetify.config'

export default defineNuxtConfig({
  compatibilityDate: '2025-07-15',
  devtools: { enabled: true },
  app: {
    head: {
      // The CSS layers' order, lowest first, before any stylesheet: the first one to name a layer decides its place.
      // In a CSS file it loses in dev, where Vuetify's and UnoCSS's sheets load first (same as TIM).
      style: [{
        innerHTML: '@layer uno-base, uno-theme, vuetify-core, vuetify-components, vuetify-overrides, vuetify-utilities, uno-shortcuts, uno-default, vuetify-final;',
        tagPriority: 'critical',
      }],
    },
  },
  modules: [
    '@unocss/nuxt',
    'vuetify-nuxt-module',
    '@nuxt/fonts',
    '@vueuse/nuxt',
  ],
  // The families are named in layers.css (--font-ui, --font-code), self-hosted at build time.
  fonts: {
    defaults: { subsets: ['latin', 'latin-ext'] },
  },
  css: [
    'assets/styles/layers.css',
  ],
  runtimeConfig: {
    // NUXT_DATA_DIR: repositories in <dataDir>/repos/<owner>/<name>.git. Relative to the working directory.
    dataDir: './data',
  },
  vuetify: {
    moduleOptions: {
      // Nuxt 4 has a built-in useLayout; Vuetify's is auto-imported as useVLayout instead.
      prefixComposables: ['useLayout'],
      styles: { configFile: 'app/assets/styles/settings.scss' },
      // The theme is rendered on the server from a cookie (or the browser's Sec-CH-Prefers-Color-Scheme on the
      // first visit), so the page doesn't flash light before turning dark.
      ssrClientHints: {
        reloadOnFirstRequest: false,
        prefersColorScheme: true,
        prefersColorSchemeOptions: { useBrowserThemeOnly: false },
        viewportSize: true,
      },
    },
    vuetifyOptions: vuetifyConfig,
  },
})
