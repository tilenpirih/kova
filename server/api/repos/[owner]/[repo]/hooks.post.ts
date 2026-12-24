import { z } from 'zod'

const body = z.object({
  url: z.url({ protocol: /^https?$/ }).max(2000),
  secret: z.string().max(200).default(''),
  events: z.array(z.enum(HOOK_EVENTS)).min(1),
  format: z.enum(HOOK_FORMATS).default('github'),
})

/** A new webhook, greeted with a ping as GitHub does. */
export default defineEventHandler(async event => {
  const user = requireUser(event)
  const { repo } = await openRepo(event, 'maintain')
  const input = await readValidatedBody(event, body.parse)
  const url = await hookUrl(user, input.url)
  const id = insert('INSERT INTO webhooks (repo_id, url, secret, events, format, internal) VALUES (?, ?, ?, ?, ?, ?)', repo.id, url.href, input.secret, input.events.join(' '), input.format, Number(user.isAdmin))
  audit(event, 'repo.webhook_added', repoTarget(repo), { url: url.origin + url.pathname })
  const hook = { id, url: url.href, secret: input.secret, events: input.events.join(' '), format: input.format, internal: Number(user.isAdmin) }
  await deliver(hook, 'ping', pingBody(hook, repo))
  return { id }
})
