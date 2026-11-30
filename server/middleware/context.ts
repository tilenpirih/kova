const SAFE = new Set(['GET', 'HEAD', 'OPTIONS'])

/** Who is asking and the site's settings, for every handler and the server render. */
export default defineEventHandler(async event => {
  // Another site's page can't change anything here: SameSite=Lax keeps the session cookie off its POSTs, and this
  // refuses any that a browser marks as coming from elsewhere. (git and API clients send no Origin.)
  if (!SAFE.has(event.method)) {
    const origin = getHeader(event, 'origin')
    if (origin && new URL(origin).host !== getRequestHost(event, { xForwardedHost: true }))
      throw createError({ statusCode: 403, statusMessage: 'Cross-site request refused' })
  }
  rememberOrigin(getRequestURL(event, { xForwardedHost: true, xForwardedProto: true }).origin)
  event.context.site = { ...getSite(), oauth: oauthProviders().map(p => ({ id: p.id, name: p.name })) }
  // The browser's session; else, for API clients (a CI posting statuses), a token or password in Authorization.
  event.context.user = sessionUser(event) ?? (getHeader(event, 'authorization') ? await basicAuthUser(event) : undefined)
})
