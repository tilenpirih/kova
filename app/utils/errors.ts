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
  return data?.statusMessage || data?.message || (error as Error)?.message || 'Something went wrong'
}
