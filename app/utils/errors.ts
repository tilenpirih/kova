interface ZodIssue { message: string, path?: (string | number)[] }

/** What went wrong in a $fetch, for an alert: the API's message, or the first invalid field. */
export function errorMessage(error: unknown) {
  const data = (error as { data?: { statusMessage?: string, message?: string, data?: { issues?: ZodIssue[] } } })?.data
  // readValidatedBody's 400 carries zod's issues as JSON in `message`.
  let issue = data?.data?.issues?.[0]
  if (!issue && data?.message?.startsWith('[')) {
    try {
      issue = (JSON.parse(data.message) as ZodIssue[])[0]
    }
    catch {}
  }
  if (issue)
    return issue.path?.length ? `${issue.path.join('.')}: ${issue.message}` : issue.message
  // No answer at all (offline, the server restarting): ofetch's own message is the URL and "<no response>".
  if (!data && (error as Error)?.name === 'FetchError' && !(error as { response?: unknown }).response)
    return $t('Couldn\'t reach the server. Check your connection and try again.')
  // A translated message comes in `message` (h3 keeps statusMessage to ASCII); the untranslated ones have both.
  return data?.message || data?.statusMessage || (error as Error)?.message || $t('Something went wrong')
}
