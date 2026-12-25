// Installable as an app, with an offline page (public/sw.js). Not in dev, where it would only get in the way.
export default defineNuxtPlugin(() => {
  if (!import.meta.dev && 'serviceWorker' in navigator)
    navigator.serviceWorker.register('/sw.js').catch(() => {})
  const user = useUser()
  onNuxtReady(() => watch(() => user.value?.id, id => id && void resumePushes(id).catch(() => {}), { immediate: true }))
})
