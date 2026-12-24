<script setup lang="ts">
useHead({ title: t('Create an account') })
const site = useSite()
if (useUser().value)
  await navigateTo('/', { replace: true })
const form = reactive({ name: '', email: '', password: '' })
const error = ref('')
const busy = ref(false)

async function submit() {
  busy.value = true
  error.value = ''
  try {
    await $fetch('/api/auth/register', { method: 'POST', body: form })
    reloadNuxtApp({ path: '/' })
  }
  catch (e) {
    error.value = errorMessage(e)
  }
  finally {
    busy.value = false
  }
}
</script>

<template>
  <div class="page-container py-12 flex justify-center">
    <v-card variant="outlined" class="w-full max-w-100 border-outline-variant" :title="t('Join {name}', { name: site.name })">
      <v-form class="flex flex-col gap-3 px-4 pb-4" @submit.prevent="submit">
        <v-alert
          v-if="site.registration === 'closed'" type="info" variant="tonal" density="compact"
          :text="t('Registration is closed. Ask an admin for an account.')"
        />
        <template v-else>
          <v-alert v-if="error" type="error" variant="tonal" density="compact" :text="error" />
          <v-text-field v-model="form.name" :label="t('Username')" :hint="t('Your name in URLs: letters, digits, - _ and .')" autocomplete="username" autofocus />
          <v-text-field v-model="form.email" :label="t('Email')" type="email" autocomplete="email" />
          <v-password-input v-model="form.password" :label="t('Password')" :hint="t('At least 8 characters')" autocomplete="new-password" />
          <v-btn type="submit" color="primary" size="large" :loading="busy" :text="t('Create account')" />
          <oauth-buttons />
        </template>
        <p class="text-body-medium text-center">
          {{ t('Have an account?') }} <nuxt-link to="/login" class="text-primary">
            {{ t('Sign in') }}
          </nuxt-link>
        </p>
      </v-form>
    </v-card>
  </div>
</template>
