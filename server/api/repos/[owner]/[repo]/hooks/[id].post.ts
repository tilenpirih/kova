import { z } from 'zod'

const body = z.discriminatedUnion('action', [
  z.object({ action: z.literal('ping') }),
  z.object({ action: z.literal('redeliver'), delivery: z.number().int() }),
  z.object({ action: z.literal('active'), active: z.boolean() }),
  // secret left out: it stays; empty: no longer signed.
  z.object({ action: z.literal('edit'), url: z.url({ protocol: /^https?$/ }).max(2000), secret: z.string().max(200).optional(), events: z.array(z.enum(HOOK_EVENTS)).min(1), format: z.enum(HOOK_FORMATS) }),
])

/** Ping a webhook, send one of its deliveries again (the same payload, a new delivery id), change it, or pause and resume it. */
export default defineEventHandler(async event => {
  const user = requireUser(event)
  const { repo } = await openRepo(event, 'maintain')
  const input = await readValidatedBody(event, body.parse)
  const hook = one<HookRow>('SELECT id, url, secret, events, format, internal FROM webhooks WHERE id = ? AND repo_id = ?', Number(getRouterParam(event, 'id')), repo.id)
  if (!hook)
    throw createError({ statusCode: 404, message: t('No such webhook') })
  if (input.action === 'active') {
    run('UPDATE webhooks SET active = ? WHERE id = ?', input.active ? 1 : 0, hook.id)
    return { ok: true }
  }
  if (input.action === 'edit') {
    // The same address stays as it was allowed: a maintainer may change the events of one an admin pointed inside.
    const same = new URL(input.url).href === hook.url
    const url = same ? new URL(hook.url) : await hookUrl(user, input.url)
    run('UPDATE webhooks SET url = ?, secret = ?, events = ?, format = ?, internal = ? WHERE id = ?', url.href, input.secret ?? hook.secret, input.events.join(' '), input.format, same ? hook.internal : Number(user.isAdmin), hook.id)
    audit(event, 'repo.webhook_changed', repoTarget(repo), { url: url.origin + url.pathname })
    return { ok: true }
  }
  if (input.action === 'ping')
    return deliver(hook, 'ping', pingBody(hook, repo))
  const old = one<{ event: string, payload: string }>('SELECT event, payload FROM webhook_deliveries WHERE id = ? AND webhook_id = ?', input.delivery, hook.id)
  if (!old)
    throw createError({ statusCode: 404, message: t('No such delivery') })
  return deliver(hook, old.event, old.payload)
})
