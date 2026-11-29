import { z } from 'zod'

const body = z.object({
  url: z.url({ protocol: /^https?$/ }).max(2000),
  secret: z.string().max(200).default(''),
  events: z.array(z.enum(HOOK_EVENTS)).min(1),
})

/**
 * A new webhook, greeted with a ping as GitHub does. Only admins may point one at this machine or its network (a CI
 * next door); for everyone else such a URL could read what the network hides.
 */
export default defineEventHandler(async event => {
  const user = requireUser(event)
  const { repo } = await openRepo(event, 'admin')
  const input = await readValidatedBody(event, body.parse)
  const url = new URL(input.url)
  // ponytail: checked when it's added; a name that later resolves inside the network isn't caught. Check per delivery if that matters.
  if (!user.isAdmin && !await isPublicHost(url.hostname))
    throw createError({ statusCode: 400, statusMessage: `${url.hostname} isn't on the internet: only admins add webhooks to this network` })
  const id = insert('INSERT INTO webhooks (repo_id, url, secret, events) VALUES (?, ?, ?, ?)', repo.id, url.href, input.secret, input.events.join(' '))
  const hook = { id, url: url.href, secret: input.secret, events: input.events.join(' ') }
  await deliver(hook, 'ping', JSON.stringify({ zen: 'Keep it light.', hook_id: id, hook: { id, type: 'Repository', events: input.events, active: true, config: { url: url.href, content_type: 'json' } }, repository: { id: repo.id, full_name: `${repo.owner}/${repo.name}` } }))
  return { id }
})
