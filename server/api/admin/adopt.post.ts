import { z } from 'zod'

const body = z.object({ owner: z.string().min(1), name: z.string().min(1) })

/**
 * Registers a repository found on disk. Its owner is the user or organization of that name; if there's none, an
 * organization is made, with the admin as owner. Adopted repos start private.
 */
export default defineEventHandler(async event => {
  const admin = requireAdmin(event)
  const input = await readValidatedBody(event, body.parse)
  const dir = repoDir(useRuntimeConfig().dataDir, input.owner, input.name)
  if (!dir || !await isRepo(dir))
    throw createError({ statusCode: 404, message: $t('No such repository on disk') })
  if (findRepo(input.owner, input.name))
    throw createError({ statusCode: 409, message: $t('Already adopted') })
  const pushedAt = await lastCommitDate(dir)
  const description = await readDescription(dir)
  const id = transaction(() => {
    let ownerId = one<{ id: number }>('SELECT id FROM users WHERE name = ?', input.owner)?.id
    if (!ownerId) {
      assertFreeName(input.owner)
      ownerId = insert(`INSERT INTO users (kind, name) VALUES ('org', ?)`, input.owner)
      run(`INSERT INTO org_members (org_id, user_id, role) VALUES (?, ?, 'owner')`, ownerId, admin.id)
    }
    const id = insert('INSERT INTO repos (owner_id, name, description, private, pushed_at) VALUES (?, ?, ?, 1, ?)', ownerId, input.name, description, pushedAt && new Date(pushedAt).toISOString().replace(/\.\d+Z$/, 'Z'))
    audit(event, 'repo.adopted', { type: 'repo', id, name: `${input.owner}/${input.name}` })
    return id
  })
  await refreshSchedules(id, dir).catch(() => {})
  return { ok: true }
})
