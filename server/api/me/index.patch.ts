import { z } from 'zod'
import { isThemeName } from '#shared/themes'
import { locales } from '#wordbake/server'

// Formats the pages know (app/stores/dates.ts).
const body = z.object({
  fullName: z.string().trim().max(100).optional(),
  email: z.email().max(200).optional(),
  timezone: z.string().refine(tz => Intl.supportedValuesOf('timeZone').includes(tz) || tz === 'UTC', { error: () => t('Unknown time zone') }).nullable().optional(),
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
  return { ok: true }
})
