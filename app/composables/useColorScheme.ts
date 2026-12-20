/** Light, dark, or as the device is set (System). */
export type SchemeChoice = 'light' | 'dark' | 'system'

const prefersDark = () => import.meta.client && window.matchMedia('(prefers-color-scheme: dark)').matches

/**
 * From TIM: the light/dark choice, in a cookie for a year; as the device by default. The theme itself is vuetify0's
 * (plugins/theme.ts): the server renders the one the `color-scheme` cookie holds, and this keeps that cookie on the
 * theme last shown, so a page loads in the right one. System follows the device as it switches
 * (plugins/color-scheme.client.ts).
 */
export function useColorScheme() {
  const cookie = useCookie<SchemeChoice>('scheme', { default: () => 'system', maxAge: 365 * 24 * 60 * 60, sameSite: 'lax' })
  const shown = useCookie<'light' | 'dark'>('color-scheme', { maxAge: 365 * 24 * 60 * 60, sameSite: 'lax' })
  // Shared, so every switch shows the same.
  const choice = useState<SchemeChoice>('scheme', () => cookie.value)
  // The plugin's instance rather than useTheme(), which needs a component's setup: the colour-scheme plugin calls this.
  const theme = useNuxtApp().$theme
  function apply() {
    const name = choice.value === 'system' ? (prefersDark() ? 'dark' : 'light') : choice.value
    if (theme.selectedId.value !== name)
      theme.select(name)
    shown.value = name
  }
  function set(value: SchemeChoice) {
    choice.value = cookie.value = value
    apply()
  }
  return { choice: readonly(choice), set, apply }
}
