import type { ZodError } from 'zod'

// SQLite's codes for a row that is there already: by a UNIQUE column, or by the key.
const UNIQUE = new Set([2067, 1555])

/**
 * What a failed request says, and what of it is logged. A request zod refuses says what's wrong in words ("title: Too
 * small …"), not in zod's issues as JSON. A page that isn't there (or isn't theirs) is an answer, not a fault: Nitro logs
 * what a page throws as `fatal` with its stack, so bots looking for /wp-login.php would bury the errors that matter.
 */
export default defineNitroPlugin(nitro => {
  // Called before the answer is written (Nitro's onError), so it carries the new message.
  nitro.hooks.hook('error', (error, { event }) => {
    const refused = error as Error & { data?: unknown, statusCode?: number, fatal?: boolean }
    // h3 keeps what the validator threw as the cause; its issues are what a JSON message is.
    const issues = [error, error.cause, refused.data].map(e => (e as ZodError | undefined)?.issues).find(Array.isArray)
    if (issues?.length)
      error.message = issues.slice(0, 3).map(i => i.path.length ? `${i.path.join('.')}: ${i.message}` : i.message).join('; ')
    // Two asked for the same new thing at the same moment: the check before saw neither, the database refuses one.
    const refusal = [error, error.cause as Error | undefined].find(e => UNIQUE.has((e as { errcode?: number } | undefined)?.errcode ?? 0))
    if (refusal) {
      // Still said in the log: a check that's missing looks the same.
      console.warn(`[db] ${event?.method} ${event?.path.split('?')[0]}: ${refusal.message}`)
      Object.assign(error, { statusCode: 409, message: t('That exists already'), unhandled: false })
    }
    if (refused.fatal && (refused.statusCode ?? 500) < 500)
      refused.fatal = false
  })
})
