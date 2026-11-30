<script setup lang="ts">
useHead({ title: 'Sign in' })
const route = useRoute()
const site = useSite()
const form = reactive({ login: '', password: '', code: '' })
// ?code=1: signed in with another account, which still needs the two-factor code. ?error=: that went wrong.
const viaProvider = route.query.code === '1'
const needsCode = ref(viaProvider)
const error = ref(String(route.query.error ?? ''))
const busy = ref(false)

// Only a path on this site: ?next=https://elsewhere must not send anyone off after signing in.
const next = computed(() => String(route.query.next ?? '').startsWith('/') && !String(route.query.next).startsWith('//') ? String(route.query.next) : '/')

async function submit() {
  busy.value = true
  error.value = ''
  try {
    const result = viaProvider
      ? await $fetch<{ needsCode?: boolean }>('/api/auth/code', { method: 'POST', body: { code: form.code } })
      : await $fetch<{ needsCode?: boolean }>('/api/auth/login', { method: 'POST', body: { ...form, code: needsCode.value ? form.code : undefined } })
    if (result.needsCode)
      needsCode.value = true
    else
      reloadNuxtApp({ path: next.value })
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
    <v-card variant="outlined" class="w-full max-w-100 border-outline-variant" :title="`Sign in to ${site.name}`">
      <v-form class="flex flex-col gap-3 px-4 pb-4" @submit.prevent="submit">
        <v-alert v-if="error" type="error" variant="tonal" density="compact" :text="error" />
        <template v-if="!needsCode">
          <v-text-field v-model="form.login" label="Username or email" autocomplete="username" autofocus />
          <v-text-field v-model="form.password" label="Password" type="password" autocomplete="current-password" />
        </template>
        <v-text-field
          v-else v-model="form.code" label="Code from your authenticator app" inputmode="numeric" autocomplete="one-time-code"
          autofocus maxlength="6"
        />
        <v-btn type="submit" color="primary" size="large" :loading="busy" text="Sign in" />
        <oauth-buttons v-if="!needsCode" :next="next" />
        <p v-if="site.registration === 'open'" class="text-body-medium text-center">
          New here? <nuxt-link to="/register" class="text-primary">
            Create an account
          </nuxt-link>
        </p>
      </v-form>
    </v-card>
  </div>
</template>
