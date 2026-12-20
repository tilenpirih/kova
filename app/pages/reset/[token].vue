<script setup lang="ts">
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
    <app-card variant="outlined" class="w-full max-w-100 border-outline-variant" :title="t('A new password for {site}', { site: site.name })" :subtitle="link ? `@${link.name}` : undefined">
      <form v-if="link" novalidate class="flex flex-col gap-3 px-4 pb-4" @submit.prevent="submit">
        <app-alert v-if="error" type="error" variant="tonal" density="compact" :text="error" />
        <!-- For password managers: which account this is. -->
        <input :value="link.name" autocomplete="username" hidden>
        <app-password-input v-model="password" :label="t('New password')" :hint="t('At least 8 characters')" autocomplete="new-password" autofocus />
        <app-btn type="submit" color="primary" size="large" :loading="busy" :text="t('Save password')" />
      </form>
      <app-alert v-else type="warning" variant="tonal" class="mx-4 mb-4" :text="linkError ? errorMessage(linkError) : t('This link doesn\'t work.')" />
    </app-card>
  </div>
</template>
