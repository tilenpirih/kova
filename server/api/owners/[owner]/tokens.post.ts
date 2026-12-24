import { z } from 'zod'

const body = z.object({ name: z.string().trim().min(1).max(60), role: z.enum(['read', 'write', 'maintain', 'admin']), publicKey: z.string().trim().max(16_384).optional() })

/**
 * A token for every repo of the organization and its subgroups, new ones too, with a role in them: a service account
 * that isn't anyone's. Shown once. For its owners.
 */
export default defineEventHandler(async event => {
  const org = openOwner(event)
  const user = requireOrgOwner(event, org)
  const { name, role, publicKey } = await readValidatedBody(event, body.parse)
  const bot = createBot({ orgId: org.id }, org.name.split('/').join('-'), name, role, user.id, publicKey)
  audit(event, 'org.token_created', { type: 'org', id: org.id, name: org.name }, { name, role, login: bot.login, fingerprint: bot.fingerprint })
  return bot
})
