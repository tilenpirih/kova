import { z } from 'zod'

const body = z.object({ login: z.string().trim().min(1).max(200) })

/**
 * "Forgot password": a link to set a new one, by email, when the server sends email. The answer is the same whether
 * the account exists or not, so it doesn't tell who has one.
 */
export default defineEventHandler(async event => {
  rateLimit(event, `forgot:${clientIp(event)}`, 5, 15)
  const { login } = await readValidatedBody(event, body.parse)
  if (!canMail())
    throw createError({ statusCode: 400, statusMessage: 'This server sends no email: ask an admin for a link to set a new password' })
  const user = one<{ id: number, email: string, name: string }>(
    `SELECT id, email, name FROM users WHERE kind = 'user' AND disabled_at IS NULL AND email IS NOT NULL AND (name = ? OR email = ?)`,
    login,
    login,
  )
  if (user) {
    const url = createLink('reset', user.email, { userId: user.id })
    sendMail(user.email, `A new password for ${event.context.site.name}`, `Someone (hopefully you) asked to set a new password for ${user.name}. The link works for a day:\n${url}\n\nIf it wasn't you, ignore this email: nothing changes.\n`)
  }
  return { ok: true }
})
