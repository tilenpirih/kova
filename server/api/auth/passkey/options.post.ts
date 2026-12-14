/**
 * Starts a passkey sign-in: any of this site's passkeys on the device will do. The login page asks on every visit (for
 * the browser's autofill), and it costs a random challenge, so it isn't counted against the sign-in rate limit.
 */
export default defineEventHandler(event => authenticationOptions(event))
