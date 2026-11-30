import { z } from 'zod'

const body = z.object({ isAdmin: z.boolean().optional(), disabled: z.boolean().optional() })

/** Makes someone an admin or not; turns an account off (signed out everywhere, no way in) or on again. */
export default defineEventHandler(async event => {
  const admin = requireAdmin(event)
  const id = Number(getRouterParam(event, 'id'))
  const { isAdmin, disabled } = await readValidatedBody(event, body.parse)
  if (id === admin.id && (isAdmin === false || disabled))
    throw createError({ statusCode: 400, statusMessage: 'Not on your own account' })
  transaction(() => {
    if (isAdmin !== undefined)
      run(`UPDATE users SET is_admin = ? WHERE id = ? AND kind = 'user'`, Number(isAdmin), id)
    if (disabled !== undefined) {
      run(`UPDATE users SET disabled_at = ? WHERE id = ? AND kind = 'user'`, disabled ? now() : null, id)
      if (disabled)
        run('DELETE FROM sessions WHERE user_id = ?', id)
    }
  })
  return { ok: true }
})
