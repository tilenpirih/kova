import { z } from 'zod'

const body = z.object({
  login: z.string().trim().min(1).max(200),
  password: z.string().min(1).max(200),
  code: z.string().trim().max(10).optional(),
})

export default defineEventHandler(async event => {
  rateLimit(event, `login:${clientIp(event)}`, 20, 15)
  const { login, password, code } = await readValidatedBody(event, body.parse)
  const checked = await checkCredentials(event, login, password).catch((e: Error) => {
    console.error(`LDAP: ${e.message}`)
    throw createError({ statusCode: 503, message: $t('The directory (LDAP) can\'t be reached: try again soon, or tell an admin') })
  })
  if (!checked) {
    auditFailedSignIn(event, login, 'password')
    throw createError({ statusCode: 401, message: $t('Wrong name, email or password') })
  }
  if (checked.disabled) {
    auditFailedSignIn(event, login, 'disabled')
    throw createError({ statusCode: 403, message: $t('This account is turned off. Ask an admin.') })
  }
  if (checked.totp) {
    // The page asks for the code and sends everything again.
    if (!code)
      return { needsCode: true }
    if (!acceptTotpCode(checked.user.id, code)) {
      auditFailedSignIn(event, checked.user.name, 'code')
      throw createError({ statusCode: 401, message: $t('Wrong code') })
    }
  }
  startSession(event, checked.user.id, checked.method)
  return { ok: true }
})
