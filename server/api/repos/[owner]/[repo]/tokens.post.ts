import { z } from 'zod'

const body = z.object({ name: z.string().trim().min(1).max(60), role: z.enum(['read', 'write', 'maintain', 'admin']) })

/** A token for this repo alone (a deploy script, a CI elsewhere), with a role in it. Shown once. For its admins. */
export default defineEventHandler(async event => {
  const user = requireUser(event)
  const { repo } = await openRepo(event, 'admin')
  const { name, role } = await readValidatedBody(event, body.parse)
  const bot = createBot({ repoId: repo.id }, repo.name, name, role, user.id)
  audit(event, 'repo.token_created', repoTarget(repo), { name, role, login: bot.login })
  return bot
})
