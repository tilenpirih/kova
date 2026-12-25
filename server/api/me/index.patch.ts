import { z } from 'zod'
import { isThemeName } from '#shared/themes'
import { locales } from '#wordbake/server'

// Whatever Intl takes, older names too: supportedValuesOf leaves out Asia/Calcutta or Europe/Kiev, which browsers report.
function isZone(tz: string) {
  try {
    return /^[a-z]/i.test(tz) && !!new Intl.DateTimeFormat('en', { timeZone: tz })
  }
  catch {
    return false
  }
}

// Formats the pages know (app/stores/dates.ts).
const body = z.object({
  fullName: z.string().trim().max(100).optional(),
  email: z.email().max(200).optional(),
  timezone: z.string().refine(isZone, { error: () => t('Unknown time zone') }).nullable().optional(),
  dateFormat: z.enum(['DD.MM.YYYY', 'YYYY-MM-DD', 'DD/MM/YYYY', 'MM/DD/YYYY']).nullable().optional(),
  timeFormat: z.enum(['HH:mm', 'hh:mm A']).nullable().optional(),
  emailNotifications: z.boolean().optional(),
  theme: z.string().refine(isThemeName, { error: () => t('Unknown theme') }).nullable().optional(),
  locale: z.string().refine(code => locales.some(l => l.code === code), { error: () => t('Unknown language') }).nullable().optional(),
})

/** The user's profile and how they see dates and times. */
export default defineEventHandler(async event => {
  const user = requireUser(event)
  const input = await readValidatedBody(event, body.parse)
  if (input.email && input.email !== user.email)
    requireConfirmed(event)
  if (input.email && one('SELECT 1 FROM users WHERE email = ? AND id != ?', input.email, user.id))
    throw createError({ statusCode: 409, message: t('Another account has this email') })
  const columns = { fullName: 'full_name', email: 'email', timezone: 'timezone', dateFormat: 'date_format', timeFormat: 'time_format', emailNotifications: 'email_notifications', theme: 'theme', locale: 'locale' } as const
  transaction(() => {
    for (const [key, column] of Object.entries(columns)) {
      const value = input[key as keyof typeof input]
      if (value !== undefined)
        run(`UPDATE users SET ${column} = ? WHERE id = ?`, typeof value === 'boolean' ? Number(value) : value, user.id)
    }
  })
  // Password links go there from now on.
  if (input.email && input.email !== user.email)
    audit(event, 'auth.email_changed', userTarget(user), { from: user.email, to: input.email })
  return { ok: true }
})
