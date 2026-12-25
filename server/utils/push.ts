import type { Vapid } from './webpush'

// Notifications pushed to browsers that asked (Settings → Profile): webpush.ts encrypts, this keeps the keys and
// sends. A subscription the push service says is gone (404, 410) is dropped.

let keys: Vapid | undefined

/** The server's key pair, made the first time it's needed and kept in settings; the first worker to save one wins. */
export function vapid() {
  if (!keys) {
    run('INSERT INTO settings (key, value) VALUES (\'vapid\', ?) ON CONFLICT (key) DO NOTHING', JSON.stringify(vapidKeys()))
    keys = JSON.parse(one<{ value: string }>('SELECT value FROM settings WHERE key = \'vapid\'')!.value) as Vapid
  }
  return keys
}

/** Sends one notification to each of the user's browsers; never throws, never waits for the answer. */
export function pushTo(userId: number, message: { title: string, body: string, url: string }) {
  // Those of a session that ended went with it (ON DELETE CASCADE); one that ran out goes at the next sign-in.
  const subs = all<{ id: number, endpoint: string, p256dh: string, auth: string }>(
    `SELECT id, endpoint, p256dh, auth FROM push_subscriptions p WHERE user_id = ?
     AND (session IS NULL OR EXISTS (SELECT 1 FROM sessions WHERE token_hash = p.session AND expires_at > ?))`,
    userId,
    now(),
  )
  if (!subs.length)
    return
  const payload = JSON.stringify(message)
  // Only an admin's own may be on this network (api/me/push.post.ts).
  const internal = !!userById(userId)?.isAdmin
  const subject = siteUrl()
  for (const sub of subs) {
    outbound(sub.endpoint, {
      method: 'POST',
      internal,
      signal: AbortSignal.timeout(10_000),
      headers: { 'Authorization': vapidAuth(sub.endpoint, vapid(), subject), 'Content-Encoding': 'aes128gcm', 'Content-Type': 'application/octet-stream', 'TTL': '86400', 'Urgency': 'normal' },
      body: encryptPush(payload, sub),
    }).then(res => {
      if (res.status === 404 || res.status === 410)
        run('DELETE FROM push_subscriptions WHERE id = ?', sub.id)
      else if (!res.ok)
        console.warn(`[push] ${new URL(sub.endpoint).host}: ${res.status}`)
    }, (error: Error) => console.warn(`[push] ${new URL(sub.endpoint).host}: ${error.message}`))
  }
}
