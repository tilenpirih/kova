import { z } from 'zod'
import { isThemeName } from '#shared/themes'
import { themeColors } from '../../../vuetify.config'

const hex = z.string().regex(/^#[0-9a-f]{6}$/i)
const overrides = z.partialRecord(z.enum(themeColors as [string, ...string[]]), hex)

const body = z.object({
  name: z.string().trim().min(1).max(60),
  color: z.union([z.literal(''), hex]),
  colors: z.object({ light: overrides, dark: overrides }),
  theme: z.string().refine(t => t === 'custom' || isThemeName(t), 'Unknown theme'),
  style: z.enum(['tonalSpot', 'vibrant', 'expressive', 'fidelity', 'neutral', 'monochrome']),
  registration: z.enum(['open', 'closed']),
})

export default defineEventHandler(async event => {
  requireAdmin(event)
  return saveSite(await readValidatedBody(event, body.parse))
})
