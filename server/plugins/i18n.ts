import { z } from 'zod'

// zod's own messages ("Too small: expected string to have >=8 characters") in the request's language too; ours are
// $t() in a function, so they're made as each request is checked, not once at start.
const MESSAGES: Record<string, z.core.$ZodErrorMap> = { en: z.locales.en().localeError, sl: z.locales.sl().localeError }

export default defineNitroPlugin(() => {
  z.config({ localeError: issue => (MESSAGES[currentLocale()] ?? MESSAGES.en!)(issue) })
})
