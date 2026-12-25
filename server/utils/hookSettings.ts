import type { H3Event } from 'h3'
import type { Webhook, WebhookDelivery } from '#shared/types/git'
import type { AuditTarget } from './audit'
import type { HookRow } from './webhooks'
import { z } from 'zod'

// Webhooks as their settings change them: a repo's, or an organization's, which hears of every repo in it and in its
// subgroups. What they send, and when: webhooks.ts.

export interface HookHolder {
  column: 'repo_id' | 'org_id'
  id: number
  target: AuditTarget
  /** Whose it is, in its ping. */
  about: object
}

/** The repo of the address, for its maintainers. */
export async function repoHooks(event: H3Event): Promise<HookHolder> {
  const { repo } = await openRepo(event, 'maintain')
  return { column: 'repo_id', id: repo.id, target: repoTarget(repo), about: { repository: { id: repo.id, full_name: `${repo.owner}/${repo.name}` } } }
}

/** The organization of the address, for its owners. */
export function orgHooks(event: H3Event): HookHolder {
  const org = openOwner(event)
  requireOrgOwner(event, org)
  return { column: 'org_id', id: org.id, target: { type: 'org', id: org.id, name: org.name }, about: { organization: { id: org.id, login: org.name } } }
}

/** One of theirs, by the address's id. */
function openHook(event: H3Event, holder: HookHolder) {
  const hook = one<HookRow>(`SELECT id, url, secret, events, format, internal FROM webhooks WHERE id = ? AND ${holder.column} = ?`, Number(getRouterParam(event, 'id')), holder.id)
  if (!hook)
    throw createError({ statusCode: 404, message: t('No such webhook') })
  return hook
}

/** GitHub's ping: sent when a hook is added, and by its "Send a ping" button. */
function ping(hook: HookRow, holder: HookHolder) {
  const type = holder.column === 'org_id' ? 'Organization' : 'Repository'
  const payload = { zen: 'Keep it light.', hook_id: hook.id, hook: { id: hook.id, type, events: hook.events.split(' '), active: true, config: { url: hook.url, content_type: 'json' } }, ...holder.about } // i18n: the ping GitHub sends
  return deliver(hook, 'ping', hook.format === 'github' ? JSON.stringify(payload) : chatBody(hook.format, 'ping', payload))
}

// In the log without its query: some services put the secret there.
const logged = (url: string) => ({ url: new URL(url).origin + new URL(url).pathname })
const kind = (holder: HookHolder) => holder.target.type

/** Theirs, each with its last delivery's status. */
export function listHooks(holder: HookHolder): Webhook[] {
  return all<{ id: number, url: string, secret: string, events: string, format: string, active: number, lastStatus: number | null, delivered: number }>(
    `SELECT w.id, w.url, w.secret, w.events, w.format, w.active, d.status AS lastStatus, d.id IS NOT NULL AS delivered
     FROM webhooks w LEFT JOIN webhook_deliveries d ON d.id = (SELECT max(id) FROM webhook_deliveries WHERE webhook_id = w.id)
     WHERE w.${holder.column} = ? ORDER BY w.id`,
    holder.id,
  ).map(h => ({ id: h.id, url: h.url, format: h.format, signed: !!h.secret, events: h.events.split(' '), active: !!h.active, ...(h.delivered && { lastStatus: h.lastStatus }) }))
}

const url = z.url({ protocol: /^https?$/ }).max(2000)
const events = z.array(z.enum(HOOK_EVENTS)).min(1)
const newHook = z.object({ url, secret: z.string().max(200).default(''), events, format: z.enum(HOOK_FORMATS).default('github') })

/** A new webhook, greeted with a ping as GitHub does. */
export async function addHook(event: H3Event, holder: HookHolder) {
  const user = requireUser(event)
  const input = await readValidatedBody(event, newHook.parse)
  const hook = { url: (await hookUrl(user, input.url)).href, secret: input.secret, events: input.events.join(' '), format: input.format, internal: Number(user.isAdmin) }
  const id = insert(`INSERT INTO webhooks (${holder.column}, url, secret, events, format, internal) VALUES (?, ?, ?, ?, ?, ?)`, holder.id, hook.url, hook.secret, hook.events, hook.format, hook.internal)
  audit(event, `${kind(holder)}.webhook_added`, holder.target, logged(hook.url))
  await ping({ id, ...hook }, holder)
  return { id }
}

const change = z.discriminatedUnion('action', [
  z.object({ action: z.literal('ping') }),
  z.object({ action: z.literal('redeliver'), delivery: z.number().int() }),
  z.object({ action: z.literal('active'), active: z.boolean() }),
  // secret left out: it stays; empty: no longer signed.
  z.object({ action: z.literal('edit'), url, secret: z.string().max(200).optional(), events, format: z.enum(HOOK_FORMATS) }),
])

/** Ping a webhook, send one of its deliveries again (the same payload, a new delivery id), change it, or pause and resume it. */
export async function changeHook(event: H3Event, holder: HookHolder) {
  const user = requireUser(event)
  const input = await readValidatedBody(event, change.parse)
  const hook = openHook(event, holder)
  if (input.action === 'active') {
    run('UPDATE webhooks SET active = ? WHERE id = ?', input.active ? 1 : 0, hook.id)
    return { ok: true }
  }
  if (input.action === 'edit') {
    // The same address stays as it was allowed: a maintainer may change the events of one an admin pointed inside.
    const same = new URL(input.url).href === hook.url
    const url = same ? hook.url : (await hookUrl(user, input.url)).href
    run('UPDATE webhooks SET url = ?, secret = ?, events = ?, format = ?, internal = ? WHERE id = ?', url, input.secret ?? hook.secret, input.events.join(' '), input.format, same ? hook.internal : Number(user.isAdmin), hook.id)
    audit(event, `${kind(holder)}.webhook_changed`, holder.target, logged(url))
    return { ok: true }
  }
  if (input.action === 'ping')
    return ping(hook, holder)
  const old = one<{ event: string, payload: string }>('SELECT event, payload FROM webhook_deliveries WHERE id = ? AND webhook_id = ?', input.delivery, hook.id)
  if (!old)
    throw createError({ statusCode: 404, message: t('No such delivery') })
  return deliver(hook, old.event, old.payload)
}

/** A webhook's last 50 deliveries, newest first, with what was sent and what came back. */
export function hookDeliveries(event: H3Event, holder: HookHolder) {
  return all<WebhookDelivery>(
    `SELECT id, guid, event, payload, status, response, duration_ms AS durationMs, created_at AS createdAt
     FROM webhook_deliveries WHERE webhook_id = ? ORDER BY id DESC`,
    openHook(event, holder).id,
  )
}

/** Removes a webhook and its delivery log. */
export function removeHook(event: H3Event, holder: HookHolder) {
  const hook = openHook(event, holder)
  run('DELETE FROM webhooks WHERE id = ?', hook.id)
  audit(event, `${kind(holder)}.webhook_removed`, holder.target, logged(hook.url))
  return { ok: true }
}
