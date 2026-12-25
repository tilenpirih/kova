/**
 * A token for every repo of the organization and its subgroups, new ones too, with a role in them: a service account
 * that isn't anyone's. Shown once. For its owners.
 */
export default defineEventHandler(async event => {
  const org = openOwner(event)
  const user = requireOrgOwner(event, org)
  const { name, role, ...more } = await readValidatedBody(event, newBot.parse)
  const bot = createBot({ orgId: org.id }, org.name.split('/').join('-'), name, role, user.id, more)
  audit(event, 'org.token_created', { type: 'org', id: org.id, name: org.name }, { name, role, login: bot.login, fingerprint: bot.fingerprint, expiresAt: more.expiresAt })
  return bot
})
