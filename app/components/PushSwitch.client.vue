<script setup lang="ts">
const { t } = useI18n({ useScope: 'local' })

// Notifications pushed to this browser (public/sw.js shows them), on or off right away, per device. Hidden where the
// browser can't do it.
const supported = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window
const on = ref(false)
const busy = ref(false)
onMounted(async () => {
  if (supported)
    on.value = !!await (await navigator.serviceWorker.getRegistration())?.pushManager.getSubscription()
})
async function toggle(want: boolean | null) {
  busy.value = true
  try {
    if (want) {
      if (await Notification.requestPermission() !== 'granted')
        throw new Error(t('The browser said no: allow notifications for this site in its settings, then try again'))
      // The app registers its worker in production; here too, for whoever turns pushes on in dev.
      await navigator.serviceWorker.register('/sw.js')
      const registration = await navigator.serviceWorker.ready
      const { publicKey } = await $fetch<{ publicKey: string }>('/api/push')
      const subscription = await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: publicKey })
      await $fetch('/api/me/push', { method: 'POST', body: subscription.toJSON() })
      toast.success(t('This browser shows your notifications now'))
    }
    else {
      const subscription = await (await navigator.serviceWorker.getRegistration())?.pushManager.getSubscription()
      if (subscription) {
        await $fetch('/api/me/push', { method: 'DELETE', body: { endpoint: subscription.endpoint } })
        await subscription.unsubscribe()
      }
    }
    on.value = !!want
  }
  catch (e) {
    toast.error(e)
  }
  finally {
    busy.value = false
  }
}
</script>

<template>
  <v-switch
    v-if="supported" :model-value="on" :loading="busy" :disabled="busy" color="primary" hide-details
    :label="t('Show them on this device too, as they happen (asks the browser first)')" @update:model-value="toggle"
  />
</template>

<i18n lang="json">
{
  "en": {
    "Show them on this device too, as they happen (asks the browser first)": "Show them on this device too, as they happen (asks the browser first)",
    "The browser said no: allow notifications for this site in its settings, then try again": "The browser said no: allow notifications for this site in its settings, then try again",
    "This browser shows your notifications now": "This browser shows your notifications now"
  },
  "sl": {
    "Show them on this device too, as they happen (asks the browser first)": "Prikaži jih sproti tudi na tej napravi (brskalnik najprej vpraša)",
    "The browser said no: allow notifications for this site in its settings, then try again": "Brskalnik je zavrnil: v njegovih nastavitvah dovolite obvestila za to stran, nato poskusite znova",
    "This browser shows your notifications now": "Ta brskalnik zdaj prikazuje vaša obvestila"
  }
}
</i18n>
