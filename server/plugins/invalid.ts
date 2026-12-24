import type { ZodError } from 'zod'

/** A request zod refuses says what's wrong in words ("title: Too small …"), not in zod's issues as JSON. */
export default defineNitroPlugin(nitro => {
  // Called before the answer is written (Nitro's onError), so it carries the new message.
  nitro.hooks.hook('error', error => {
    // h3 keeps what the validator threw as the cause; its issues are what a JSON message is.
    const issues = [error, error.cause, (error as { data?: unknown }).data].map(e => (e as ZodError | undefined)?.issues).find(Array.isArray)
    if (issues?.length)
      error.message = issues.slice(0, 3).map(i => i.path.length ? `${i.path.join('.')}: ${i.message}` : i.message).join('; ')
  })
})
