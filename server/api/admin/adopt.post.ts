import { z } from 'zod'

const body = z.object({ owner: z.string().min(1), name: z.string().min(1) })

/**
 * Registers a repository found on disk. Its owner is the user or organization of that name; if there's none, an
 * organization is made, with the admin as owner. Adopted repos start private.
 */
export default defineEventHandler(async event => {
  const admin = requireAdmin(event)
  const input = await readValidatedBody(event, body.parse)
  const dir = repoDir(useRuntimeConfig(event).dataDir, input.owner, input.name)
  if (!dir || !await isRepo(dir))
    throw createError({ statusCode: 404, statusMessage: 'No such repository on disk' })
  if (findRepo(input.owner, input.name))
    throw createError({ statusCode: 409, statusMessage: 'Already adopted' })
  const pushedAt = await lastCommitDate(dir)
  const description = await readDescription(dir)
  transaction(() => {
    let ownerId = one<{ id: number }>('SELECT id FROM users WHERE name = ?', input.owner)?.id
    if (!ownerId) {
      assertFreeName(input.owner)
      ownerId = insert(`INSERT INTO users (kind, name) VALUES ('org', ?)`, input.owner)
      run(`INSERT INTO org_members (org_id, user_id, role) VALUES (?, ?, 'owner')`, ownerId, admin.id)
    }
    run('INSERT INTO repos (owner_id, name, description, private, pushed_at) VALUES (?, ?, ?, 1, ?)', ownerId, input.name, description, pushedAt && new Date(pushedAt).toISOString().replace(/\.\d+Z$/, 'Z'))
  })
  return { ok: true }
})
