/** What went wrong in a $fetch, for an alert: the API's message (server/plugins/invalid.ts words a refused field's). */
export function errorMessage(error: unknown) {
  const data = (error as { data?: { statusMessage?: string, message?: string } })?.data
  // No answer at all (offline, the server restarting): ofetch's own message is the URL and "<no response>".
  if (!data && (error as Error)?.name === 'FetchError' && !(error as { response?: unknown }).response)
    return t('Couldn\'t reach the server. Check your connection and try again.')
  // A translated message comes in `message` (h3 keeps statusMessage to ASCII); the untranslated ones have both.
  return data?.message || data?.statusMessage || (error as Error)?.message || t('Something went wrong')
}
