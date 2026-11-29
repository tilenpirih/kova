/** Light, dark, or as the device is set (System). */
export type SchemeChoice = 'light' | 'dark' | 'system'

const prefersDark = () => import.meta.client && window.matchMedia('(prefers-color-scheme: dark)').matches

/**
 * From TIM: the light/dark choice, in a cookie for a year; as the device by default. The theme itself is
 * vuetify-nuxt-module's: it renders on the server in the theme its `color-scheme` cookie holds and updates that cookie
 * whenever the theme changes, so a page loads in the right one. System follows the device as it switches
 * (plugins/color-scheme.client.ts).
 */
export function useColorScheme() {
  const cookie = useCookie<SchemeChoice>('scheme', { default: () => 'system', maxAge: 365 * 24 * 60 * 60, sameSite: 'lax' })
  // Shared, so every switch shows the same.
  const choice = useState<SchemeChoice>('scheme', () => cookie.value)
  // Vuetify's instance rather than useTheme(), which works only in a component's setup: the plugin calls this too.
  const theme = useNuxtApp().$vuetify.theme
  function apply() {
    const name = choice.value === 'system' ? (prefersDark() ? 'dark' : 'light') : choice.value
    if (theme.global.name.value !== name)
      theme.change(name)
  }
  function set(value: SchemeChoice) {
    choice.value = cookie.value = value
    apply()
  }
  return { choice: readonly(choice), set, apply }
}
