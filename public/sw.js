// The service worker: pages from the network as always, and when there's none, the offline page instead of the
// browser's error. Nothing else is cached; API calls, assets and git's HTTP traffic pass by untouched.
const OFFLINE = '/offline.html'

globalThis.addEventListener('install', event => {
  event.waitUntil(caches.open('offline').then(cache => cache.add(OFFLINE)).then(() => globalThis.skipWaiting()))
})
globalThis.addEventListener('activate', event => event.waitUntil(globalThis.clients.claim()))
globalThis.addEventListener('fetch', event => {
  if (event.request.mode === 'navigate')
    event.respondWith(fetch(event.request).catch(() => caches.match(OFFLINE)))
})

// Notifications pushed by the server (Settings → Profile turns them on per browser): shown with the site's logo;
// clicking one opens its page, in a tab that has it already if there is one.
globalThis.addEventListener('push', event => {
  const m = event.data ? event.data.json() : {}
  event.waitUntil(globalThis.registration.showNotification(m.title || 'Kova', { body: m.body, icon: '/site/logo', tag: m.url, data: { url: m.url } }))
})
globalThis.addEventListener('notificationclick', event => {
  event.notification.close()
  const url = new URL(event.notification.data?.url || '/', globalThis.location.origin).href
  event.waitUntil(globalThis.clients.matchAll({ type: 'window' }).then(tabs => {
    const tab = tabs.find(t => t.url === url)
    return tab ? tab.focus() : globalThis.clients.openWindow(url)
  }))
})
