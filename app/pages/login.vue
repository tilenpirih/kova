<script setup lang="ts">
import type { PublicKeyCredentialRequestOptionsJSON } from '@simplewebauthn/browser'
import { mdiFingerprint } from '@mdi/js'
import { browserSupportsWebAuthn, browserSupportsWebAuthnAutofill, startAuthentication, WebAuthnAbortService } from '@simplewebauthn/browser'

const { t } = useI18n({ useScope: 'local' })
const { t: tg } = useI18n({ useScope: 'global' })
useHead({ title: tg('Sign in') })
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
    <v-card variant="outlined" class="w-full max-w-100 border-outline-variant" :title="t('Sign in to {name}', { name: site.name })">
      <v-form v-if="forgot" class="flex flex-col gap-3 px-4 pb-4" @submit.prevent="sendLink">
        <v-alert v-if="error" type="error" variant="tonal" density="compact" :text="error" />
        <template v-if="!site.mail">
          <p class="text-body-medium">
            {{ t('Ask an admin: they can send you a link to set a new password.') }}
          </p>
        </template>
        <v-alert v-else-if="sent" type="success" variant="tonal" density="compact" :text="t('If there\'s an account for that, a link to set a new password is on its way to its email.')" />
        <template v-else>
          <v-text-field v-model="form.login" :label="t('Username or email')" autocomplete="username" autofocus />
          <v-btn type="submit" color="primary" size="large" :loading="busy" :disabled="!form.login.trim()" :text="t('Email me a link')" />
        </template>
        <v-btn variant="text" :text="t('Back to sign in')" @click="forgot = false; sent = false; error = ''" />
      </v-form>
      <v-form v-else class="flex flex-col gap-3 px-4 pb-4" @submit.prevent="submit">
        <v-alert v-if="route.query.done === 'password' && !error" type="success" variant="tonal" density="compact" :text="t('Password saved: sign in with it.')" />
        <v-alert v-if="error" type="error" variant="tonal" density="compact" :text="error" />
        <template v-if="!needsCode">
          <v-text-field v-model="form.login" :label="t('Username or email')" autocomplete="username webauthn" autofocus />
          <v-password-input v-model="form.password" :label="tg('Password')" autocomplete="current-password" />
          <v-btn variant="text" size="small" class="self-end -mt-2" :text="t('Forgot password?')" @click="forgot = true; error = ''" />
        </template>
        <v-text-field
          v-else v-model="form.code" :label="t('Code from your authenticator app')" inputmode="numeric" autocomplete="one-time-code"
          autofocus maxlength="6"
        />
        <v-btn type="submit" color="primary" size="large" :loading="busy" :text="tg('Sign in')" />
        <v-btn v-if="passkeys && !needsCode" :prepend-icon="mdiFingerprint" variant="outlined" size="large" :disabled="busy" :text="t('Sign in with a passkey')" @click="signInWithPasskey()" />
        <oauth-buttons v-if="!needsCode" :next="next" />
        <p v-if="site.registration === 'open'" class="text-body-medium text-center">
          {{ t('New here?') }} <nuxt-link to="/register" class="text-primary">
            {{ t('Create an account') }}
          </nuxt-link>
        </p>
      </v-form>
    </v-card>
  </div>
</template>

<i18n lang="json">
{
  "en": {
    "Ask an admin: they can send you a link to set a new password.": "Ask an admin: they can send you a link to set a new password.",
    "Back to sign in": "Back to sign in",
    "Code from your authenticator app": "Code from your authenticator app",
    "Create an account": "Create an account",
    "Email me a link": "Email me a link",
    "Forgot password?": "Forgot password?",
    "If there's an account for that, a link to set a new password is on its way to its email.": "If there's an account for that, a link to set a new password is on its way to its email.",
    "New here?": "New here?",
    "Password saved: sign in with it.": "Password saved: sign in with it.",
    "Sign in to {name}": "Sign in to {name}",
    "Sign in with a passkey": "Sign in with a passkey",
    "Username or email": "Username or email"
  },
  "sl": {
    "Ask an admin: they can send you a link to set a new password.": "Obrnite se na skrbnika: lahko vam pošlje povezavo za nastavitev novega gesla.",
    "Back to sign in": "Nazaj na prijavo",
    "Code from your authenticator app": "Koda iz vaše aplikacije za preverjanje pristnosti",
    "Create an account": "Ustvarite račun",
    "Email me a link": "Pošlji mi povezavo po e-pošti",
    "Forgot password?": "Ste pozabili geslo?",
    "If there's an account for that, a link to set a new password is on its way to its email.": "Če tak račun obstaja, je povezava za nastavitev novega gesla na poti na njegov e-poštni naslov.",
    "New here?": "Ste novi tukaj?",
    "Password saved: sign in with it.": "Geslo shranjeno: prijavite se z njim.",
    "Sign in to {name}": "Prijava v {name}",
    "Sign in with a passkey": "Prijava s ključem za dostop",
    "Username or email": "Uporabniško ime ali e-pošta"
  }
}
</i18n>
