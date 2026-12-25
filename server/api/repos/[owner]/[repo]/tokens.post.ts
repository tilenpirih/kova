/**
 * A token for this repo alone (a deploy script, a CI elsewhere), with a role in it, shown once; or with a public key a
 * deploy key, for git over SSH. For its admins.
 */
export default defineEventHandler(async event => {
  const user = requireUser(event)
  const { repo } = await openRepo(event, 'admin')
  const { name, role, ...more } = await readValidatedBody(event, newBot.parse)
  const bot = createBot({ repoId: repo.id }, repo.name, name, role, user.id, more)
  audit(event, 'repo.token_created', repoTarget(repo), { name, role, login: bot.login, fingerprint: bot.fingerprint, expiresAt: more.expiresAt })
  return bot
})
