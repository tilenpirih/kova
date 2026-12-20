import type { ThemeContext } from '@vuetify/v0'
import { createThemePlugin, foreground, useTheme, V0UnheadThemeAdapter } from '@vuetify/v0'

/** Light or dark, as the server renders it: the `color-scheme` cookie, else the browser's client hint, else light. */
export type Scheme = 'light' | 'dark'

// The page's light and dark themes through vuetify0: its unhead adapter writes both as
// [data-theme="light"|"dark"] { --v-theme-<name>: r,g,b } in a <style> the server renders, and data-theme on <html>.
// The colours are the site's or the person's (site.ts works them out on the server, so no colour library ships).
export default defineNuxtPlugin({
  name: 'theme',
  dependsOn: ['site'],
  setup(nuxtApp): { provide: { theme: ThemeContext } } {
    const brand = useState<Record<Scheme, Record<string, string>>>('brand')
    // Decided once on the server and handed over in the payload, so hydration paints the same theme.
    const scheme = useState<Scheme>('scheme-name', () => serverScheme())
    // on-background is what Vuetify derived for text on the page; the CSS uses it (text-medium-emphasis).
    const colors = (mode: Scheme) => ({ ...brand.value[mode], 'on-background': foreground(brand.value[mode].background!) })
    nuxtApp.vueApp.use(createThemePlugin({
      adapter: new V0UnheadThemeAdapter({ prefix: 'v-theme', stylesheetId: 'theme' }),
      rgb: true,
      target: null,
      default: scheme.value,
      themes: {
        light: { dark: false, colors: colors('light') },
        dark: { dark: true, colors: colors('dark') },
      },
    }))
    const theme = nuxtApp.vueApp.runWithContext(() => useTheme())
    useHead({ style: [{ id: 'theme-overlays', innerHTML: computed(() => overlays(theme.colors.value)) }] })
    return { provide: { theme } }
  },
})

// From vuetify-nuxt-module: the cookie holds the theme last shown, which the browser keeps up to date
// (useColorScheme); a first visit asks Chromium for its Sec-CH-Prefers-Color-Scheme, and Critical-CH makes it send
// the request again with it, so even that page arrives in the right theme.
function serverScheme(): Scheme {
  if (import.meta.client)
    return 'light'
  const HINT = 'Sec-CH-Prefers-Color-Scheme'
  for (const header of ['Accept-CH', 'Vary', 'Critical-CH'])
    useResponseHeader(header).value = HINT
  const cookie = useCookie('color-scheme').value
  if (cookie === 'light' || cookie === 'dark')
    return cookie
  return useRequestHeader(HINT) === 'dark' ? 'dark' : 'light'
}

/**
 * Vuetify's overlay multipliers: hover, focus and the picked state show twice as strong on a dark colour in the light
 * theme, and on a light one in the dark theme (a component filled with the colour uses its --c-overlay, utils/ui.ts).
 */
export function overlays(themes: Record<string, Record<string, string>>) {
  return Object.entries(themes).map(([name, colors]) => {
    const vars = Object.entries(colors)
      .filter(([key, value]) => !key.startsWith('on-') && /^#[\da-f]{6}/i.test(value))
      .map(([key, value]) => `--v-theme-${key}-overlay-multiplier:${(luma(value) > 0.18) === (name === 'dark') ? 2 : 1}`)
    return `[data-theme="${name}"]{${vars.join(';')}}`
  }).join('')
}

/** Relative luminance (Vuetify's getLuma, the Y of XYZ). */
function luma(hex: string) {
  const [r, g, b] = [1, 3, 5].map(i => {
    const c = Number.parseInt(hex.slice(i, i + 2), 16) / 255
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  }) as [number, number, number]
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
