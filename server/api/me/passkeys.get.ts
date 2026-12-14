/** Your passkeys. */
export default defineEventHandler(event => listPasskeys(requireUser(event).id))
