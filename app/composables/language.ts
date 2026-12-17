/**
 * The language the pages are in: the cookie for this browser, and the profile too when signed in (any device then).
 * A switch loads the page again (wordbake's setLocale): its scripts are in their language.
 */
export function useLanguage() {
  const { locale, locales, setLocale } = useI18n()
  const user = useUser()
  async function set(code: string) {
    if (code === locale.value)
      return
    // First: the server picks the profile's language over the cookie.
    if (user.value)
      await $fetch('/api/me', { method: 'PATCH', body: { locale: code } }).catch(toast.error)
    await setLocale(code)
  }
  return { locale, locales, set }
}
