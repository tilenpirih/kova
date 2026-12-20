<script setup lang="ts">
import type { PublicKeyCredentialRequestOptionsJSON } from '@simplewebauthn/browser'
import { mdiFingerprint } from '@mdi/js'
import { browserSupportsWebAuthn, browserSupportsWebAuthnAutofill, startAuthentication, WebAuthnAbortService } from '@simplewebauthn/browser'

useHead({ title: t('Sign in') })
const route = useRoute()
const site = useSite()
const form = reactive({ login: '', password: '', code: '' })
// ?code=1: signed in with another account, which still needs the two-factor code. ?error=: that went wrong.
const viaProvider = route.query.code === '1'
const needsCode = ref(viaProvider)
const error = ref(String(route.query.error ?? ''))
const busy = ref(false)

// "Forgot password": a link by email when the server sends email; else an admin sends one.
const forgot = ref(false)
const sent = ref(false)
async function sendLink() {
  busy.value = true
  error.value = ''
  try {
    await $fetch('/api/auth/forgot', { method: 'POST', body: { login: form.login } })
    sent.value = true
  }
  catch (e) {
    error.value = errorMessage(e)
  }
  finally {
    busy.value = false
  }
}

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

// Passkeys: the button, and the browser's autofill on the username field (it offers this site's passkeys as you
// focus it). Starting one ceremony cancels the other; cancelling one in the device's dialog isn't an error.
const passkeys = ref(false)
async function signInWithPasskey(autofill = false) {
  let checking = !autofill
  if (checking) {
    busy.value = true
    error.value = ''
  }
  try {
    const optionsJSON = await $fetch<PublicKeyCredentialRequestOptionsJSON>('/api/auth/passkey/options', { method: 'POST' })
    const response = await startAuthentication({ optionsJSON, useBrowserAutofill: autofill })
    busy.value = checking = true
    await $fetch('/api/auth/passkey', { method: 'POST', body: { response } })
    reloadNuxtApp({ path: next.value })
  }
  catch (e) {
    if (!['AbortError', 'NotAllowedError'].includes((e as Error).name))
      error.value = errorMessage(e)
    // An autofill offer the button cancelled leaves the button's spinner alone.
    if (checking)
      busy.value = false
    // The autofill offer ends with any ceremony: put it back after the button's.
    if (!autofill && await browserSupportsWebAuthnAutofill())
      signInWithPasskey(true)
  }
}
onMounted(async () => {
  passkeys.value = browserSupportsWebAuthn()
  if (!viaProvider && await browserSupportsWebAuthnAutofill())
    signInWithPasskey(true)
})
onBeforeUnmount(() => WebAuthnAbortService.cancelCeremony())
</script>

<template>
  <div class="page-container py-12 flex justify-center">
    <app-card variant="outlined" class="w-full max-w-100 border-outline-variant" :title="t('Sign in to {name}', { name: site.name })">
      <form v-if="forgot" novalidate class="flex flex-col gap-3 px-4 pb-4" @submit.prevent="sendLink">
        <app-alert v-if="error" type="error" variant="tonal" density="compact" :text="error" />
        <template v-if="!site.mail">
          <p class="text-body-medium">
            {{ t('Ask an admin: they can send you a link to set a new password.') }}
          </p>
        </template>
        <app-alert v-else-if="sent" type="success" variant="tonal" density="compact" :text="t('If there\'s an account for that, a link to set a new password is on its way to its email.')" />
        <template v-else>
          <app-text-field v-model="form.login" :label="t('Username or email')" autocomplete="username" autofocus />
          <app-btn type="submit" color="primary" size="large" :loading="busy" :disabled="!form.login.trim()" :text="t('Email me a link')" />
        </template>
        <app-btn variant="text" :text="t('Back to sign in')" @click="forgot = false; sent = false; error = ''" />
      </form>
      <form v-else novalidate class="flex flex-col gap-3 px-4 pb-4" @submit.prevent="submit">
        <app-alert v-if="route.query.done === 'password' && !error" type="success" variant="tonal" density="compact" :text="t('Password saved: sign in with it.')" />
        <app-alert v-if="error" type="error" variant="tonal" density="compact" :text="error" />
        <template v-if="!needsCode">
          <app-text-field v-model="form.login" :label="t('Username or email')" autocomplete="username webauthn" autofocus />
          <app-password-input v-model="form.password" :label="t('Password')" autocomplete="current-password" />
          <app-btn variant="text" size="small" class="self-end -mt-2" :text="t('Forgot password?')" @click="forgot = true; error = ''" />
        </template>
        <app-text-field
          v-else v-model="form.code" :label="t('Code from your authenticator app')" inputmode="numeric" autocomplete="one-time-code"
          autofocus maxlength="6"
        />
        <app-btn type="submit" color="primary" size="large" :loading="busy" :text="t('Sign in')" />
        <app-btn v-if="passkeys && !needsCode" :prepend-icon="mdiFingerprint" variant="outlined" size="large" :disabled="busy" :text="t('Sign in with a passkey')" @click="signInWithPasskey()" />
        <oauth-buttons v-if="!needsCode" :next="next" />
        <p v-if="site.registration === 'open'" class="text-body-medium text-center">
          {{ t('New here?') }} <nuxt-link to="/register" class="text-primary">
            {{ t('Create an account') }}
          </nuxt-link>
        </p>
      </form>
    </app-card>
  </div>
</template>
