import { z } from 'zod'

const body = z.object({
  login: z.string().trim().min(1).max(200),
  password: z.string().min(1).max(200),
  code: z.string().trim().max(10).optional(),
})

export default defineEventHandler(async event => {
  rateLimit(event, `login:${clientIp(event)}`, 20, 15)
  const { login, password, code } = await readValidatedBody(event, body.parse)
  const checked = await checkPassword(login, password)
  if (!checked)
    throw createError({ statusCode: 401, statusMessage: 'Wrong name, email or password' })
  if (checked.disabled)
    throw createError({ statusCode: 403, statusMessage: 'This account is turned off. Ask an admin.' })
  if (checked.totp) {
    // The page asks for the code and sends everything again.
    if (!code)
      return { needsCode: true }
    if (!acceptTotpCode(checked.user.id, code))
      throw createError({ statusCode: 401, statusMessage: 'Wrong code' })
  }
  startSession(event, checked.user.id)
  return { ok: true }
})
