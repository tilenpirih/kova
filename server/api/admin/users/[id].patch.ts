import { z } from 'zod'

const body = z.object({ isAdmin: z.boolean() })

export default defineEventHandler(async event => {
  const admin = requireAdmin(event)
  const id = Number(getRouterParam(event, 'id'))
  const { isAdmin } = await readValidatedBody(event, body.parse)
  if (id === admin.id && !isAdmin)
    throw createError({ statusCode: 400, statusMessage: 'You can\'t take away your own admin rights' })
  run(`UPDATE users SET is_admin = ? WHERE id = ? AND kind = 'user'`, Number(isAdmin), id)
  return { ok: true }
})
