import type { H3Event } from 'h3'

const SAFE = new Set(['GET', 'HEAD', 'OPTIONS'])

// Where CI jobs talk to the server with their own tokens (artifacts.ts reads those): not people's, so not wrong ones that
// would soon have their address locked out.
const RUNNER = /^\/(?:api\/actions|api\/actions_pipeline|twirp)\//

// Bodies that are written to disk or read by git as they come, or read once it's known whose they are.
const STREAMED = /^\/(?:api\/actions\/|api\/actions_pipeline\/|twirp\/|api\/repos\/[^/]+\/[^/]+\/releases\/\d+\/assets)|^\/(?!api\/)[^?]*\.git\//

// Someone the site asks for two-factor sign-in: until it's set up they're no one to the rest of the API, but may read
// their own settings, set it up and sign out. The pages send them there (app/middleware/two-factor.global.ts).
const SETTING_UP = (event: H3Event) => /^\/api\/me\/(?:totp|confirm)(?:\?|$)|^\/api\/auth\/logout(?:\?|$)/.test(event.path) || (event.method === 'GET' && /^\/api\/me(?:[/?]|$)/.test(event.path))

/** Who is asking and the site's settings, for every handler and the server render. */
export default defineEventHandler(async event => {
  patient(event)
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
  let session = sessionUser(event)
  if (session && lacksTwoFactor(session)) {
    event.context.halfUser = { ...session, setUpTwoFactor: true }
    session = SETTING_UP(event) ? event.context.halfUser : undefined
  }
  event.context.user = session ?? (getHeader(event, 'authorization') && !RUNNER.test(event.path) ? await basicAuthUser(event) : undefined)
  if (!SAFE.has(event.method) && !STREAMED.test(event.path))
    await limitBody(event, event.context.user || event.context.halfUser ? MAX_BODY : MAX_STRANGER_BODY)
  // Their language from their profile, whichever device this is; else wordbake's pick (the cookie, the browser's).
  if (event.context.user?.locale)
    event.context.locale = event.context.user.locale
  // An admin's browser, not a token (a script may call http://127.0.0.1): the address links in emails use.
  if (session?.isAdmin)
    rememberOrigin(getRequestURL(event, { xForwardedHost: true, xForwardedProto: true }).origin)
})
