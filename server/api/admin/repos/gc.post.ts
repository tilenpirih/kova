import { z } from 'zod'

const body = z.object({ owner: z.string().min(1), name: z.string().min(1) })

/** Packs a repository now (git gc): what it took before and after. Unreachable objects go after git's two weeks. */
export default defineEventHandler(async event => {
  requireAdmin(event)
  const input = await readValidatedBody(event, body.parse)
  const dir = findRepo(input.owner, input.name) && repoDir(useRuntimeConfig().dataDir, input.owner, input.name)
  if (!dir)
    throw createError({ statusCode: 404, message: t('Repository not found') })
  const before = await repoSize(dir)
  await git(dir, ['gc', '--quiet'], { timeout: 10 * 60_000 })
  forgetSize(dir)
  return { before, after: await repoSize(dir) }
})
