import { z } from 'zod'

const body = z.object({
  name: z.string().trim().regex(/^[\w-][\w.-]*$/, { error: () => $t('Letters, digits, - _ and . only') }).max(39),
  email: z.email().max(200),
  password: z.string().min(8, { error: () => $t('At least 8 characters') }).max(200),
})

/** A new account. The very first one is the site's admin; after that, only while registration is open. */
export default defineEventHandler(async event => {
  rateLimit(event, `register:${clientIp(event)}`, 10, 60)
  const { name, email, password } = await readValidatedBody(event, body.parse)
  const first = !one(`SELECT 1 FROM users WHERE kind = 'user' LIMIT 1`)
  if (!first && event.context.site.registration !== 'open' && !event.context.user?.isAdmin)
    throw createError({ statusCode: 403, message: $t('Registration is closed') })
  assertFreeName(name)
  if (one('SELECT 1 FROM users WHERE email = ?', email))
    throw createError({ statusCode: 409, message: $t('An account with this email exists') })
  const id = insert('INSERT INTO users (name, email, password_hash, is_admin) VALUES (?, ?, ?, ?)', name, email, await hashPassword(password), first ? 1 : 0)
  audit(event, 'user.created', userTarget({ id, name }), { via: event.context.user ? 'admin' : 'register' })
  // An admin adding someone stays signed in as themselves.
  if (!event.context.user)
    startSession(event, id, 'password')
  return { id, name }
})
