/**
 * The language the pages are in: the cookie for this browser, and the profile too when signed in (any device then).
 * A switch reloads the page, so everything rendered once (labels made in setup, the server's answers) is in it.
 */
export function useLanguage() {
  const { $i18n } = useNuxtApp()
  const user = useUser()
  async function set(code: string) {
    if (code === $i18n.locale.value)
      return
    await $i18n.setLocale(code as typeof $i18n.locale.value)
    if (user.value)
      await $fetch('/api/me', { method: 'PATCH', body: { locale: code } }).catch(toast.error)
    reloadNuxtApp({ force: true })
  }
  return { locale: $i18n.locale, locales: $i18n.locales, set }
}
