import { z } from 'zod'

const body = z.object({ name: z.string().trim().min(1).max(60), role: z.enum(['read', 'write', 'maintain', 'admin']), publicKey: z.string().trim().max(16_384).optional() })

/**
 * A token for this repo alone (a deploy script, a CI elsewhere), with a role in it, shown once; or with a public key a
 * deploy key, for git over SSH. For its admins.
 */
export default defineEventHandler(async event => {
  const user = requireUser(event)
  const { repo } = await openRepo(event, 'admin')
  const { name, role, publicKey } = await readValidatedBody(event, body.parse)
  const bot = createBot({ repoId: repo.id }, repo.name, name, role, user.id, publicKey)
  audit(event, 'repo.token_created', repoTarget(repo), { name, role, login: bot.login, fingerprint: bot.fingerprint })
  return bot
})
