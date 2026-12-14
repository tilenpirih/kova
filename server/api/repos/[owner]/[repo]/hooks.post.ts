import { z } from 'zod'

const body = z.object({
  url: z.url({ protocol: /^https?$/ }).max(2000),
  secret: z.string().max(200).default(''),
  events: z.array(z.enum(HOOK_EVENTS)).min(1),
  format: z.enum(HOOK_FORMATS).default('github'),
})

/**
 * A new webhook, greeted with a ping as GitHub does. Only admins may point one at this machine or its network (a CI
 * next door); for everyone else such a URL could read what the network hides.
 */
export default defineEventHandler(async event => {
  const user = requireUser(event)
  const { repo } = await openRepo(event, 'maintain')
  const input = await readValidatedBody(event, body.parse)
  const url = new URL(input.url)
  // ponytail: checked when it's added; a name that later resolves inside the network isn't caught. Check per delivery if that matters.
  if (!user.isAdmin && !await isPublicHost(url.hostname))
    throw createError({ statusCode: 400, message: $t('{hostname} isn\'t on the internet: only admins add webhooks to this network', { hostname: url.hostname }) })
  const id = insert('INSERT INTO webhooks (repo_id, url, secret, events, format) VALUES (?, ?, ?, ?, ?)', repo.id, url.href, input.secret, input.events.join(' '), input.format)
  audit(event, 'repo.webhook_added', repoTarget(repo), { url: url.origin + url.pathname })
  const hook = { id, url: url.href, secret: input.secret, events: input.events.join(' '), format: input.format }
  await deliver(hook, 'ping', pingBody(hook, repo))
  return { id }
})
