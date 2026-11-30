<script setup lang="ts">
useHead({ title: 'Create an account' })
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
    <v-card variant="outlined" class="w-full max-w-100 border-outline-variant" :title="`Join ${site.name}`">
      <v-form class="flex flex-col gap-3 px-4 pb-4" @submit.prevent="submit">
        <v-alert
          v-if="site.registration === 'closed'" type="info" variant="tonal" density="compact"
          text="Registration is closed. Ask an admin for an account."
        />
        <v-alert v-if="error" type="error" variant="tonal" density="compact" :text="error" />
        <v-text-field v-model="form.name" label="Username" hint="Your name in URLs: letters, digits, - _ and ." autocomplete="username" autofocus />
        <v-text-field v-model="form.email" label="Email" type="email" autocomplete="email" />
        <v-text-field v-model="form.password" label="Password" type="password" hint="At least 8 characters" autocomplete="new-password" />
        <v-btn type="submit" color="primary" size="large" :loading="busy" text="Create account" />
        <oauth-buttons v-if="site.registration === 'open'" />
        <p class="text-body-medium text-center">
          Have an account? <nuxt-link to="/login" class="text-primary">
            Sign in
          </nuxt-link>
        </p>
      </v-form>
    </v-card>
  </div>
</template>
