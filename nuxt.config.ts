// https://nuxt.com/docs/api/configuration/nuxt-config
import { copyFileSync } from 'node:fs'
import { join } from 'node:path'
import pkg from './package.json'
import vuetifyConfig from './vuetify.config'

export default defineNuxtConfig({
  compatibilityDate: '2025-07-15',
  // NUXT_BUILD_DIR: a second dev server (pnpm dev:demo) next to the usual one, each with its own build folder.
  buildDir: process.env.NUXT_BUILD_DIR || undefined,
  devtools: { enabled: true },
  app: {
    head: {
      // The CSS layers' order, lowest first, before any stylesheet: the first one to name a layer decides its place.
      // In a CSS file it loses in dev, where Vuetify's and UnoCSS's sheets load first (same as TIM).
      style: [{
        innerHTML: '@layer uno-base, uno-theme, vuetify-core, vuetify-components, vuetify-overrides, vuetify-utilities, uno-shortcuts, uno-default, vuetify-final;',
        tagPriority: 'critical',
      }],
      // A form sent before the page's scripts are there would reload the page and lose what's typed: kept for
      // app/plugins/early.client.ts, which sends it.
      script: [{
        innerHTML: 'early={stop(){removeEventListener("submit",early.keep,!0)},keep(e){e.target.hasAttribute("action")||(e.preventDefault(),early.form=e.target)}};addEventListener("submit",early.keep,!0)',
        tagPriority: 'critical',
      }],
    },
  },
  modules: [
    '@unocss/nuxt',
    'vuetify-nuxt-module',
    '@nuxt/fonts',
    '@vueuse/nuxt',
    '@pinia/nuxt',
    'dayjs-nuxt',
    'wordbake',
  ],
  // Languages (wordbake): keys are the English text, t('…') anywhere, baked into each language's copy of the scripts
  // when the app is built; the catalogs are i18n/locales/<code>.json (`pnpm i18n:extract`). The language isn't in the
  // URL (a user could be named "sl"): a signed-in person's choice (users.locale, server/middleware/context.ts), else the
  // kova_locale cookie, else the browser's languages.
  wordbake: {
    locales: [{ code: 'en', name: 'English' }, { code: 'sl', name: 'Slovenščina', language: 'sl-SI' }],
    strategy: 'no_prefix',
    detectBrowserLanguage: { cookieKey: 'kova_locale' },
  },
  // Dates as in DAS-PDR: stored in UTC, shown in the user's (or the browser's) time zone and formats (stores/dates.ts).
  // No timezone plugin: zones through Intl (shared/utils/zoneOffset.ts), faster and right on the days clocks change.
  dayjs: {
    locales: ['en', 'sl'],
    plugins: ['relativeTime', 'utc', 'localizedFormat'],
    defaultLocale: 'en',
  },
  vite: {
    // Pre-bundled up front, or dev bundles them the first time a page meets them and loads a second copy of Vue: dayjs
    // and its plugins (CommonJS), and the lazily loaded cropper.
    optimizeDeps: {
      include: ['dayjs', 'dayjs/plugin/relativeTime', 'dayjs/plugin/utc', 'dayjs/plugin/localizedFormat', 'dayjs/locale/en', 'dayjs/locale/sl', 'vue-advanced-cropper', 'katex', 'mermaid', 'markdown-it-emoji/lib/data/full.mjs'],
    },
  },
  // The families are named in layers.css (--font-ui, --font-code), self-hosted at build time.
  fonts: {
    defaults: { subsets: ['latin', 'latin-ext'] },
  },
  css: [
    'assets/styles/layers.css',
  ],
  hooks: {
    // The viewers' chunks under their components' names, for a page to ask for in its HTML (useViewer): the bundler
    // lists them by a hash, as several pages share them.
    'build:manifest': manifest => {
      for (const chunk of Object.values(manifest)) {
        const viewer = /^(?:CodeView|CommitDiff|RepoTree)\.client$/.exec(chunk.name ?? '')?.[0]
        if (viewer && chunk.resourceType === 'script')
          manifest[`components/${viewer}.vue`] ??= chunk
        // Not fetched ahead on every page, half a megabyte that only one with a diagram needs (app/utils/diagrams.ts), or with math;
        // nor every emoji's name, for whoever types a colon (MarkdownEditor).
        chunk.dynamicImports = chunk.dynamicImports?.filter(id => !/\/mermaid\/|\/katex\/|\/markdown-it-emoji\//.test(id))
      }
    },
  },
  // Bundled into the server, not copied whole: @mdi/js is every icon in one 2.9 MB file, and the server uses a few dozen.
  build: {
    transpile: ['@mdi/js'],
  },
  // The JSON API described as OpenAPI from the route files (their defineRouteMeta) at /api/openapi.json, in production
  // too (docs/api.md). No reference UI: Nitro's load unpinned scripts from a CDN onto this origin, where a session lives.
  nitro: {
    // GitHub's address for your pull requests, which people type.
    routeRules: { '/pulls': { redirect: '/issues?type=pulls' } },
    // The built JS and CSS also as .br and .gz, served to browsers that take them (1.7 MB of JS is ~0.5 MB brotli'd).
    // Pages and JSON are compressed as they go out (server/plugins/compress.ts).
    compressPublicAssets: { gzip: true, brotli: true },
    // wordbake adds asyncContext: t() in any server code answers in the asker's language.
    experimental: { openAPI: true },
    // Nitro drops an import that binds nothing unless its module is listed here: dayjs-nuxt's `import 'dayjs/locale/sl'`
    // with it, and the server wrote "3 days ago" on a Slovenian page (the browser then "pred 3 dnevi").
    moduleSideEffects: ['dayjs/locale/'],
    // A file for each of its 870 languages: bundled into one, or every start reads and keeps them all.
    externals: { inline: ['linguist-languages'] },
    openAPI: {
      meta: { title: 'Kova API', description: 'The JSON API behind Kova\'s pages, for scripts and tools: a personal access token (Settings → Tokens) as Authorization: Bearer <token>.', version: pkg.version },
      route: '/api/openapi.json',
      production: 'runtime',
      ui: { scalar: false, swagger: false },
    },
    hooks: {
      // The launcher for several workers (KOVA_WORKERS) beside the server it starts: .output/server/cluster.mjs.
      compiled(nitro) {
        if (!nitro.options.dev)
          copyFileSync(join(nitro.options.rootDir, 'server/cluster.mjs'), join(nitro.options.output.serverDir, 'cluster.mjs'))
      },
    },
  },
  runtimeConfig: {
    // NUXT_DATA_DIR: repositories in <dataDir>/repos/<owner>/<name>.git. Relative to the working directory.
    dataDir: './data',
    // NUXT_BASE_URL: the site's address in webhook payloads; else the one it was last opened at.
    baseUrl: '',
    // NUXT_SMTP_URL (smtp://user:password@host:587, smtps:// for TLS from the start) turns on notification emails, from
    // NUXT_SMTP_FROM ("Git <git@example.com>"; else noreply at the site's host).
    smtpUrl: '',
    smtpFrom: '',
    // Sign in with another account (server/utils/oauth.ts), each with an app this site registers there; its callback
    // URL is <site>/api/auth/oauth/<github|google|oidc>/callback. NUXT_OAUTH_GITHUB_ID and _SECRET (github.com →
    // Settings → Developer settings → OAuth Apps); NUXT_OAUTH_GOOGLE_ID and _SECRET (Google Cloud → Credentials →
    // OAuth client ID, a web application); any OpenID Connect provider (GitLab, Microsoft, Keycloak, Authentik …):
    // NUXT_OAUTH_OIDC_ISSUER, _ID, _SECRET, and _NAME for its button.
    oauth: { githubId: '', githubSecret: '', googleId: '', googleSecret: '', oidcIssuer: '', oidcId: '', oidcSecret: '', oidcName: '' },
    // Sign in with a directory's username and password (server/utils/ldap.ts): NUXT_LDAP_URL (ldap:// or ldaps://) and
    // NUXT_LDAP_BASE (where people are, e.g. ou=people,dc=example,dc=com) turn it on. NUXT_LDAP_BIND_DN and
    // _BIND_PASSWORD: the account that searches (else anonymous). NUXT_LDAP_FILTER finds someone by what they typed
    // ({login}); narrow it to a group with (memberOf=…). The attributes: their username, email and full name. Active
    // Directory: filter (&(objectClass=user)(|(sAMAccountName={login})(mail={login}))), username sAMAccountName, name
    // displayName. NUXT_LDAP_START_TLS=true upgrades ldap://; a private CA goes in NODE_EXTRA_CA_CERTS.
    ldap: {
      url: '',
      base: '',
      bindDn: '',
      bindPassword: '',
      filter: '(|(uid={login})(mail={login}))',
      usernameAttribute: 'uid',
      emailAttribute: 'mail',
      nameAttribute: 'cn',
      startTls: false,
    },
    public: {
      // package.json's, or the image's tag (KOVA_VERSION when it's built): shown in Site administration and /api/health.
      version: process.env.KOVA_VERSION || pkg.version,
      // NUXT_PUBLIC_SSH_PORT: git over SSH listens here and clone URLs show it; 0 turns SSH off.
      sshPort: 2222,
    },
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
