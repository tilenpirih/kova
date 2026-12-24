import type { Site } from '#shared/types/site'
import { z } from 'zod'

const body = z.object({
  registration: z.enum(['open', 'closed']).optional(),
  twoFactor: z.enum(['optional', 'admins', 'everyone']).optional(),
  /** Markdown; '' takes it down. */
  announcement: z.object({ text: z.string().trim().max(500), kind: z.enum(['info', 'warning']) }).optional(),
})

/** Who may register, who needs two-factor sign-in, and the line at the top of every page. */
export default defineEventHandler(async event => {
  const admin = requireAdmin(event)
  const { announcement, ...input } = await readValidatedBody(event, body.parse)
  const before = getSite()
  // Whoever asks it of others has it: else this would send the admin off to set it up at once.
  if (input.twoFactor && input.twoFactor !== 'optional' && !hasTwoFactor(admin.id))
    throw createError({ statusCode: 400, message: t('Turn on two-factor sign-in for your own account first') })
  const values: Partial<Site> = Object.fromEntries(Object.entries(input).filter(([, value]) => value !== undefined))
  if (announcement && (announcement.text !== before.announcement?.text || announcement.kind !== before.announcement?.kind)) {
    values.announcement = announcement.text
      ? { ...announcement, html: renderMarkdown(announcement.text, { repo: '', ref: '', dir: '', rootIsRepo: false }), id: Date.now().toString(36) }
      : null
  }
  const changed = Object.keys(values).filter(key => values[key as keyof Site] !== before[key as keyof Site])
  const saved = saveSite(values)
  if (changed.length)
    audit(event, 'site.settings', { type: 'site' }, { changed, ...input })
  return saved
})
