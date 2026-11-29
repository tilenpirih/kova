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
