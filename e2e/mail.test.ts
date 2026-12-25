import type { Ask, Site } from './site.ts'
import assert from 'node:assert/strict'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { after, before, test } from 'node:test'
import { settled, startMailbox, startSite } from './site.ts'

// What Kova sends by email, to a mail server that keeps it: news of issues, links, and what happens to an account.

let site: Site
let mail: Awaited<ReturnType<typeof startMailbox>>
let ann: Ask, ben: Ask
const R = '/api/repos/ann/shop'

before(async () => {
  mail = await startMailbox()
  site = await startSite({ NUXT_SMTP_URL: mail.url, NUXT_BASE_URL: 'https://git.example.com' })
  ann = await site.person('ann')
  ben = await site.person('ben')
  await ann('POST', '/api/repos', { owner: 'ann', name: 'shop', private: false, readme: true })
  await ann('POST', `${R}/collaborators`, { name: 'ben', role: 'write' })
})
after(async () => {
  await site.stop()
  mail.stop()
})

test('news of an issue comes to who follows it, in their language, as one conversation', async () => {
  await ben('PATCH', '/api/me', { locale: 'sl' })
  const { number } = await ann('POST', `${R}/issues`, { title: 'Čaj je mrzel', body: 'Zelo.\n.\nRes.', assignees: ['ben'] })
  const first = await mail.next('ben@example.com')
  assert.equal(first.subject, `[ann/shop] Čaj je mrzel (#${number})`)
  assert.match(first.text, /Zelo\.\n\.\nRes\./)
  assert.ok(first.text.includes(`https://git.example.com/ann/shop/issues/${number}`), first.text)
  assert.doesNotMatch(first.text, /opened|assigned|You /)
  const { id } = await ann('POST', `${R}/issues/${number}/comments`, { body: 'Še vedno' })
  const second = await mail.next('ben@example.com')
  assert.ok(second.text.includes(`/issues/${number}#comment-${id}`), second.text)
  assert.equal(second.headers.references, first.headers.references)
  // Neither one's own doing, nor for someone who wants no email.
  await ben('PATCH', '/api/me', { emailNotifications: false })
  await ann('POST', `${R}/issues/${number}/comments`, { body: 'Zdaj je topel' })
  await settled()
  assert.deepEqual(mail.mails, [])
})

test('a new way into an account is said to its person, a new address to the old one', async () => {
  await ben('PATCH', '/api/me', { locale: 'en' })
  await ben('POST', '/api/me/tokens', { name: 'laptop' })
  const made = await mail.next('ben@example.com')
  assert.match(made.subject, /\(ben\): a security change/)
  assert.match(made.text, /An access token was made: laptop\nFrom the address 127\.0\.0\.1\.\n\n.*\nhttps:\/\/git\.example\.com\/settings\?tab=security/)
  await ben('PATCH', '/api/me', { email: 'thief@example.com' })
  assert.match((await mail.next('ben@example.com')).text, /changed to thief@example\.com/)
  await ben('PATCH', '/api/me', { email: 'ben@example.com' })
  await mail.next('thief@example.com')
  // What takes a way in away isn't news.
  const [token] = (await ben('GET', '/api/me/tokens')) as { id: number }[]
  await ben('DELETE', `/api/me/tokens/${token!.id}`)
  await settled()
  assert.deepEqual(mail.mails, [])
})

test('invitations and links for a new password', async () => {
  const { url, mailed } = await ann('POST', '/api/admin/invites', { email: 'cat@example.com' })
  assert.equal(mailed, true)
  assert.ok((await mail.next('cat@example.com')).text.includes(url), url)
  const { users } = await ann('GET', '/api/admin/users')
  const link = await ann('POST', `/api/admin/users/${users.find((u: { name: string }) => u.name === 'ben').id}/reset`)
  assert.ok((await mail.next('ben@example.com')).text.includes(link.url))
  await site.anyone('POST', new URL(link.url).pathname.replace('/reset/', '/api/auth/links/reset/'), { password: 'another-password' })
  assert.match((await mail.next('ben@example.com')).text, /A new password was set with a link/)
})

test('a token that ends within a week is said once, a short-lived one never; an issue that is due too', async () => {
  const inDays = (days: number) => new Date(Date.now() + days * 86_400_000).toISOString()
  await ann('POST', '/api/me/tokens', { name: 'old', expiresAt: inDays(5) })
  await ann('POST', '/api/me/tokens', { name: 'short', expiresAt: inDays(5) })
  await ann('POST', '/api/me/tokens', { name: 'far', expiresAt: inDays(30) })
  await ann('POST', `${R}/tokens`, { name: 'deploy', role: 'read', expiresAt: inDays(5) })
  for (let i = 0; i < 3; i++)
    await mail.next('ann@example.com')
  const db = new DatabaseSync(join(site.dir, 'data/app.db'))
  db.exec(`PRAGMA busy_timeout = 5000; UPDATE tokens SET created_at = '2026-01-01T00:00:00Z' WHERE name != 'short'`)
  db.close()
  const { number } = await ann('POST', `${R}/issues`, { title: 'The oven', dueOn: inDays(0).slice(0, 10) })
  // The first round is half a minute after the start.
  const three = [await mail.next('ann@example.com', 1000), await mail.next('ann@example.com'), await mail.next('ann@example.com')]
  // They leave at the same moment, in no order.
  const [due, ...rest] = three.sort((a, b) => Number(/It's due soon\./.test(b.text)) - Number(/It's due soon\./.test(a.text)))
  assert.match(due!.text, /It's due soon\./)
  assert.ok(due!.subject.includes(`(#${number})`))
  const told = rest.map(m => m.text).sort()
  assert.match(told[0]!, /The access token “deploy” of ann\/shop stops working on 20\d\d-.*\nhttps:\/\/git\.example\.com\/ann\/shop\/settings\?tab=access/)
  assert.match(told[1]!, /Your access token “old” \(ann\) stops working on 20\d\d-.*\nhttps:\/\/git\.example\.com\/settings\?tab=tokens/)
  await settled()
  assert.deepEqual(mail.mails, [])
})
