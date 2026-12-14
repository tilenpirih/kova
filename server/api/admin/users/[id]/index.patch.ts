import { z } from 'zod'

const body = z.object({ isAdmin: z.boolean().optional(), disabled: z.boolean().optional() })

/** Makes someone an admin or not; turns an account off (signed out everywhere, no way in) or on again. */
export default defineEventHandler(async event => {
  const admin = requireAdmin(event)
  const id = Number(getRouterParam(event, 'id'))
  const { isAdmin, disabled } = await readValidatedBody(event, body.parse)
  if (id === admin.id && (isAdmin === false || disabled))
    throw createError({ statusCode: 400, message: $t('Not on your own account') })
  const user = one<{ id: number, name: string }>(`SELECT id, name FROM users WHERE id = ? AND kind = 'user'`, id)
  if (!user)
    throw createError({ statusCode: 404, message: $t('No such user') })
  transaction(() => {
    if (isAdmin !== undefined)
      run(`UPDATE users SET is_admin = ? WHERE id = ? AND kind = 'user'`, Number(isAdmin), id)
    if (disabled !== undefined) {
      run(`UPDATE users SET disabled_at = ? WHERE id = ? AND kind = 'user'`, disabled ? now() : null, id)
      if (disabled)
        run('DELETE FROM sessions WHERE user_id = ?', id)
    }
  })
  if (isAdmin !== undefined)
    audit(event, isAdmin ? 'user.admin_granted' : 'user.admin_revoked', userTarget(user))
  if (disabled !== undefined)
    audit(event, disabled ? 'user.disabled' : 'user.enabled', userTarget(user))
  return { ok: true }
})
