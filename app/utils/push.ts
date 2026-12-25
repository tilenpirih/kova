// Notifications pushed to this browser (Settings → Preferences) are one person's: the server stops them with their
// session, and the browser remembers whose they are, to have them back once the same person signs in again.
const KEY = 'push-for'
const theirs = (userId: number) => (localStorage.getItem(KEY) ?? String(userId)) === String(userId)

export const pushSupported = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window

const subscription = async () => pushSupported() ? await (await navigator.serviceWorker.getRegistration())?.pushManager.getSubscription() : undefined

/** Whether this browser shows this person's notifications. */
export const pushesHere = async (userId: number) => !!await subscription() && theirs(userId)

/** The server sends this browser this person's notifications from now on. */
export async function sendPushes(made: PushSubscription, userId: number) {
  await $fetch('/api/me/push', { method: 'POST', body: made.toJSON() })
  localStorage.setItem(KEY, String(userId))
}

/** They signed in (again): what this browser showed them before, it does again. */
export async function resumePushes(userId: number) {
  const made = await subscription()
  if (made && theirs(userId))
    await sendPushes(made, userId)
}

/** No more pushes to this browser. */
export async function stopPushes() {
  const made = await subscription()
  if (!made)
    return
  await $fetch('/api/me/push', { method: 'DELETE', body: { endpoint: made.endpoint } })
  await made.unsubscribe()
  localStorage.removeItem(KEY)
}
