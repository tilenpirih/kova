/** What went wrong in a $fetch, for an alert: the API's message, or the first invalid field. */
export function errorMessage(error: unknown) {
  const data = (error as { data?: { statusMessage?: string, message?: string, data?: { issues?: { message: string, path?: string[] }[] } } })?.data
  const issue = data?.data?.issues?.[0]
  if (issue)
    return issue.path?.length ? `${issue.path.join('.')}: ${issue.message}` : issue.message
  return data?.statusMessage || data?.message || (error as Error)?.message || 'Something went wrong'
}
