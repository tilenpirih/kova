const SAFE = new Set(['GET', 'HEAD', 'OPTIONS'])

// Where CI jobs talk to the server with their own tokens (artifacts.ts reads those): not people's, so not wrong ones that
// would soon have their address locked out.
const RUNNER = /^\/(?:api\/actions|api\/actions_pipeline|twirp)\//

/** Who is asking and the site's settings, for every handler and the server render. */
export default defineEventHandler(async event => {
  // Another site's page can't change anything here: SameSite=Lax keeps the session cookie off its POSTs, and this
  // refuses any that a browser marks as coming from elsewhere. (git and API clients send no Origin.)
  if (!SAFE.has(event.method)) {
    const origin = getHeader(event, 'origin')
    // "null" (a sandboxed page, a file) is no address: refused as well.
    if (origin && (!URL.canParse(origin) || new URL(origin).host !== getRequestHost(event, { xForwardedHost: true })))
      throw createError({ statusCode: 403, message: t('Cross-site request refused') })
  }
  event.context.site = { ...getSite(), oauth: oauthProviders().map(p => ({ id: p.id, name: p.name })) }
  // The browser's session; else, for API clients (a CI posting statuses), a token or password in Authorization.
  const session = sessionUser(event)
  event.context.user = session ?? (getHeader(event, 'authorization') && !RUNNER.test(event.path) ? await basicAuthUser(event) : undefined)
  // Their language from their profile, whichever device this is; else wordbake's pick (the cookie, the browser's).
  if (event.context.user?.locale)
    event.context.locale = event.context.user.locale
  // An admin's browser, not a token (a script may call http://127.0.0.1): the address links in emails use.
  if (session?.isAdmin)
    rememberOrigin(getRequestURL(event, { xForwardedHost: true, xForwardedProto: true }).origin)
})
