<script setup lang="ts">
// An invite an admin sent: make the account (for the address it went to), or take it up with GitHub, Google … .
useHead({ title: t('Join') })
const route = useRoute()
const site = useSite()
const token = String(route.params.token)
const { data: link, error: linkError } = await useFetch<{ email: string }>(`/api/auth/links/invite/${token}`)
const form = reactive({ name: '', fullName: '', password: '' })
const error = ref('')
const busy = ref(false)

async function submit() {
  busy.value = true
  error.value = ''
  try {
    await $fetch(`/api/auth/links/invite/${token}`, { method: 'POST', body: form })
    reloadNuxtApp({ path: '/' })
  }
  catch (e) {
    error.value = errorMessage(e)
    busy.value = false
  }
}
</script>

<template>
  <div class="page-container py-12 flex justify-center">
    <v-card variant="outlined" class="w-full max-w-100 border-outline-variant" :title="t('Join {name}', { name: site.name })" :subtitle="link?.email">
      <v-form v-if="link" class="flex flex-col gap-3 px-4 pb-4" @submit.prevent="submit">
        <v-alert v-if="error" type="error" variant="tonal" density="compact" :text="error" />
        <v-text-field v-model="form.name" :label="t('Username')" :hint="t('Your name in URLs: letters, digits, - _ and .')" autocomplete="username" autofocus />
        <v-text-field v-model="form.fullName" :label="t('Full name')" autocomplete="name" />
        <v-password-input v-model="form.password" :label="t('Password')" :hint="t('At least 8 characters')" autocomplete="new-password" />
        <v-btn type="submit" color="primary" size="large" :loading="busy" :text="t('Create account')" />
        <oauth-buttons :invite="token" />
      </v-form>
      <v-alert v-else type="warning" variant="tonal" class="mx-4 mb-4" :text="linkError ? errorMessage(linkError) : t('This invite doesn\'t work.')" />
    </v-card>
  </div>
</template>
