<script setup lang="ts">
import { mdiContentCopy, mdiDeleteOutline, mdiKeyOutline, mdiShieldCheckOutline } from '@mdi/js'
import { renderSVG } from 'uqr'

definePageMeta({ middleware: 'auth' })
useHead({ title: 'Settings' })
const user = useUser()
const notice = ref<{ type: 'success' | 'error', text: string }>()
const fail = (e: unknown) => notice.value = { type: 'error', text: errorMessage(e) }

// Personal access tokens: for git over HTTP (instead of the password) and API clients.
const { data: tokens, refresh: refreshTokens } = await useFetch('/api/me/tokens')
const copy = (text: string) => navigator.clipboard.writeText(text)
const tokenName = ref('')
const newToken = ref('')
async function createToken() {
  try {
    newToken.value = (await $fetch<{ token: string }>('/api/me/tokens', { method: 'POST', body: { name: tokenName.value } })).token
    tokenName.value = ''
    await refreshTokens()
  }
  catch (e) {
    fail(e)
  }
}
async function deleteToken(id: number) {
  await $fetch(`/api/me/tokens/${id}`, { method: 'DELETE' }).catch(fail)
  await refreshTokens()
}

const password = reactive({ current: '', password: '' })
async function changePassword() {
  try {
    await $fetch('/api/me/password', { method: 'PUT', body: password })
    Object.assign(password, { current: '', password: '' })
    notice.value = { type: 'success', text: 'Password changed; other sessions are signed out' }
  }
  catch (e) {
    fail(e)
  }
}

// Two-factor sign-in with an authenticator app.
const { data: totp, refresh: refreshTotp } = await useFetch('/api/me/totp')
const qr = computed(() => totp.value && !totp.value.enabled ? renderSVG(totp.value.uri, { border: 1 }) : '')
const code = ref('')
const disablePassword = ref('')
async function enableTotp() {
  try {
    await $fetch('/api/me/totp', { method: 'POST', body: { code: code.value } })
    code.value = ''
    notice.value = { type: 'success', text: 'Two-factor sign-in is on. git over HTTP now needs an access token instead of the password.' }
    await refreshTotp()
  }
  catch (e) {
    fail(e)
  }
}
async function disableTotp() {
  try {
    await $fetch('/api/me/totp', { method: 'DELETE', body: { password: disablePassword.value } })
    disablePassword.value = ''
    await refreshTotp()
  }
  catch (e) {
    fail(e)
  }
}
</script>

<template>
  <div class="page-container py-8 flex flex-col gap-6 max-w-[52rem]">
    <h1 class="text-headline-small">
      Settings · {{ user?.name }}
    </h1>
    <v-snackbar :model-value="!!notice" :color="notice?.type" timeout="5000" @update:model-value="notice = undefined">
      {{ notice?.text }}
    </v-snackbar>

    <v-card variant="outlined" class="border-outline-variant" title="Access tokens" subtitle="Use one as the password for git over HTTP, or for API clients.">
      <div class="flex flex-col gap-3 px-4 pb-4">
        <v-alert v-if="newToken" type="success" variant="tonal" title="Copy your new token now: it won't be shown again">
          <div class="flex items-center gap-2 mt-2">
            <code class="font-code break-all">{{ newToken }}</code>
            <v-btn :icon="mdiContentCopy" size="small" variant="text" aria-label="Copy token" @click="copy(newToken)" />
          </div>
        </v-alert>
        <v-list v-if="tokens?.length" density="compact" class="py-0">
          <v-list-item v-for="t in tokens" :key="t.id" :prepend-icon="mdiKeyOutline" :title="t.name" :subtitle="`Created ${timeAgo(t.createdAt)} · ${t.lastUsedAt ? `last used ${timeAgo(t.lastUsedAt)}` : 'never used'}`">
            <template #append>
              <v-btn :icon="mdiDeleteOutline" variant="text" size="small" :aria-label="`Delete ${t.name}`" @click="deleteToken(t.id)" />
            </template>
          </v-list-item>
        </v-list>
        <v-form class="flex gap-2" @submit.prevent="createToken">
          <v-text-field v-model="tokenName" label="Token name, e.g. laptop" hide-details density="compact" />
          <v-btn type="submit" color="primary" :disabled="!tokenName" text="Create token" />
        </v-form>
      </div>
    </v-card>

    <v-card variant="outlined" class="border-outline-variant" title="Two-factor sign-in">
      <div class="flex flex-col gap-3 px-4 pb-4">
        <template v-if="totp?.enabled">
          <v-alert type="success" variant="tonal" :icon="mdiShieldCheckOutline" text="On: signing in asks for a code from your authenticator app." />
          <v-form class="flex gap-2" @submit.prevent="disableTotp">
            <v-text-field v-model="disablePassword" type="password" label="Your password, to turn it off" hide-details density="compact" />
            <v-btn type="submit" variant="outlined" color="error" text="Turn off" />
          </v-form>
        </template>
        <template v-else-if="totp">
          <p class="text-body-medium">
            Scan this with an authenticator app (Google Authenticator, 1Password, Aegis …), then type the code it shows.
          </p>
          <div class="flex flex-wrap gap-4 items-center">
            <!-- eslint-disable-next-line vue/no-v-html -- an SVG uqr drew from our own otpauth: URI -->
            <div class="w-44 h-44 bg-white rounded-lg p-1" v-html="qr" />
            <div class="flex flex-col gap-2">
              <span class="text-body-small text-medium-emphasis">Or enter the key:</span>
              <code class="font-code text-body-medium break-all">{{ totp.secret }}</code>
              <v-form class="flex gap-2 mt-2" @submit.prevent="enableTotp">
                <v-text-field v-model="code" label="6-digit code" inputmode="numeric" maxlength="6" hide-details density="compact" class="w-40" />
                <v-btn type="submit" color="primary" :disabled="code.length < 6" text="Turn on" />
              </v-form>
            </div>
          </div>
        </template>
      </div>
    </v-card>

    <v-card variant="outlined" class="border-outline-variant" title="Password">
      <v-form class="flex flex-col gap-3 px-4 pb-4 max-w-100" @submit.prevent="changePassword">
        <v-text-field v-model="password.current" type="password" label="Current password" autocomplete="current-password" />
        <v-text-field v-model="password.password" type="password" label="New password" hint="At least 8 characters" autocomplete="new-password" />
        <v-btn type="submit" color="primary" class="self-start" text="Change password" />
      </v-form>
    </v-card>
  </div>
</template>
