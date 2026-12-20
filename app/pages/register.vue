<script setup lang="ts">
useHead({ title: t('Create an account') })
const site = useSite()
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
    <app-card variant="outlined" class="w-full max-w-100 border-outline-variant" :title="t('Join {name}', { name: site.name })">
      <form novalidate class="flex flex-col gap-3 px-4 pb-4" @submit.prevent="submit">
        <app-alert
          v-if="site.registration === 'closed'" type="info" variant="tonal" density="compact"
          :text="t('Registration is closed. Ask an admin for an account.')"
        />
        <app-alert v-if="error" type="error" variant="tonal" density="compact" :text="error" />
        <app-text-field v-model="form.name" :label="t('Username')" :hint="t('Your name in URLs: letters, digits, - _ and .')" autocomplete="username" autofocus />
        <app-text-field v-model="form.email" :label="t('Email')" type="email" autocomplete="email" />
        <app-password-input v-model="form.password" :label="t('Password')" :hint="t('At least 8 characters')" autocomplete="new-password" />
        <app-btn type="submit" color="primary" size="large" :loading="busy" :text="t('Create account')" />
        <oauth-buttons v-if="site.registration === 'open'" />
        <p class="text-body-medium text-center">
          {{ t('Have an account?') }} <nuxt-link to="/login" class="text-primary">
            {{ t('Sign in') }}
          </nuxt-link>
        </p>
      </form>
    </app-card>
  </div>
</template>
