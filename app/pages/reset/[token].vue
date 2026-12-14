<script setup lang="ts">
const { t } = useI18n({ useScope: 'local' })
const { t: tg } = useI18n({ useScope: 'global' })

// A link to set a new password (from an admin, or "Forgot password"). With two-factor sign-in, it's a sign-in after.
useHead({ title: t('New password') })
const route = useRoute()
const site = useSite()
const token = String(route.params.token)
const { data: link, error: linkError } = await useFetch<{ email: string, name: string }>(`/api/auth/links/reset/${token}`)
const password = ref('')
const error = ref('')
const busy = ref(false)

async function submit() {
  busy.value = true
  error.value = ''
  try {
    const { signedIn } = await $fetch<{ signedIn: boolean }>(`/api/auth/links/reset/${token}`, { method: 'POST', body: { password: password.value } })
    if (signedIn)
      reloadNuxtApp({ path: '/' })
    else
      await navigateTo({ path: '/login', query: { done: 'password' } })
  }
  catch (e) {
    error.value = errorMessage(e)
    busy.value = false
  }
}
</script>

<template>
  <div class="page-container py-12 flex justify-center">
    <v-card variant="outlined" class="w-full max-w-100 border-outline-variant" :title="tg('A new password for {site}', { site: site.name })" :subtitle="link ? `@${link.name}` : undefined">
      <v-form v-if="link" class="flex flex-col gap-3 px-4 pb-4" @submit.prevent="submit">
        <v-alert v-if="error" type="error" variant="tonal" density="compact" :text="error" />
        <!-- For password managers: which account this is. -->
        <input :value="link.name" autocomplete="username" hidden>
        <v-password-input v-model="password" :label="t('New password')" :hint="tg('At least 8 characters')" autocomplete="new-password" autofocus />
        <v-btn type="submit" color="primary" size="large" :loading="busy" :text="t('Save password')" />
      </v-form>
      <v-alert v-else type="warning" variant="tonal" class="mx-4 mb-4" :text="linkError ? errorMessage(linkError) : t('This link doesn\'t work.')" />
    </v-card>
  </div>
</template>

<i18n lang="json">
{
  "en": {
    "New password": "New password",
    "Save password": "Save password",
    "This link doesn't work.": "This link doesn't work."
  },
  "sl": {
    "New password": "Novo geslo",
    "Save password": "Shrani geslo",
    "This link doesn't work.": "Ta povezava ne deluje."
  }
}
</i18n>
