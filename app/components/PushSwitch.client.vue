<script setup lang="ts">
// Notifications pushed to this browser (public/sw.js shows them), on or off right away, per device. Hidden where the
// browser can't do it.
const supported = pushSupported()
const user = useUser()
const on = ref(false)
const busy = ref(false)
onMounted(async () => {
  on.value = await pushesHere(user.value!.id)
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
      await sendPushes(await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: publicKey }), user.value!.id)
      toast.success(t('This browser shows your notifications now'))
    }
    else {
      await stopPushes()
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
