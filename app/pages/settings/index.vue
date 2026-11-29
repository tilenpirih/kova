<script setup lang="ts">
import { mdiAccountOutline, mdiCameraOutline, mdiCellphone, mdiContentCopy, mdiDeleteOutline, mdiKeyOutline, mdiLaptop, mdiShieldCheckOutline, mdiShieldLockOutline } from '@mdi/js'
import { renderSVG } from 'uqr'

definePageMeta({ middleware: 'auth' })
useHead({ title: 'Settings' })
const user = useUser()
const dates = useDates()
const route = useRoute()
const router = useRouter()
const tab = computed({ get: () => String(route.query.tab ?? 'profile'), set: t => router.replace({ query: { tab: t } }) })
const notice = ref<{ type: 'success' | 'error', text: string }>()
const fail = (e: unknown) => notice.value = { type: 'error', text: errorMessage(e) }
const saved = (text: string) => notice.value = { type: 'success', text }

// Profile and how dates and times show. Saved, the page reloads its user so every date follows at once.
const TIMEZONES = Intl.supportedValuesOf('timeZone')
const profile = reactive({
  fullName: user.value!.fullName,
  email: user.value!.email,
  timezone: user.value!.timezone,
  dateFormat: (user.value!.dateFormat ?? dates.dateFormat) as typeof DATE_FORMATS[number],
  timeFormat: (user.value!.timeFormat ?? dates.timeFormat) as typeof TIME_FORMATS[number]['value'],
})
const preview = computed(() => dates.local().tz(profile.timezone ?? dates.timezone).format(`${profile.dateFormat} ${profile.timeFormat}`))
async function saveProfile() {
  try {
    await $fetch('/api/me', { method: 'PATCH', body: profile })
    user.value = { ...user.value!, ...profile }
    saved('Saved')
  }
  catch (e) {
    fail(e)
  }
}

// Profile picture: cropped to a square and shrunk to 256 px here, so the server needs no image library.
const { data: avatars } = useNuxtData<Record<string, string>>('avatars')
const avatarInput = ref<HTMLInputElement>()
async function uploadAvatar(event: Event) {
  const file = (event.target as HTMLInputElement).files?.[0]
  if (!file)
    return
  try {
    const image = await createImageBitmap(file)
    const side = Math.min(image.width, image.height)
    const canvas = Object.assign(document.createElement('canvas'), { width: 256, height: 256 })
    canvas.getContext('2d')!.drawImage(image, (image.width - side) / 2, (image.height - side) / 2, side, side, 0, 0, 256, 256)
    // Browsers that can't write WebP (Safari) give PNG; the server takes both.
    const blob = await new Promise<Blob | null>(done => canvas.toBlob(done, 'image/webp', 0.88))
    const form = new FormData()
    form.append('avatar', blob!, 'avatar')
    await $fetch('/api/me/avatar', { method: 'POST', body: form })
    await refreshNuxtData('avatars')
    saved('Picture saved')
  }
  catch (e) {
    fail(e)
  }
  finally {
    (event.target as HTMLInputElement).value = ''
  }
}
async function removeAvatar() {
  await $fetch('/api/me/avatar', { method: 'DELETE' }).catch(fail)
  await refreshNuxtData('avatars')
}

// Personal access tokens: for git over HTTP (instead of the password) and API clients.
const { data: tokens, refresh: refreshTokens } = await useFetch('/api/me/tokens')
const { copy } = useClipboard()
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

// Where this account is signed in.
const { data: sessions, refresh: refreshSessions } = await useFetch('/api/me/sessions')
async function signOut(id: number | 'others') {
  await $fetch(`/api/me/sessions/${id}`, { method: 'DELETE' }).catch(fail)
  await refreshSessions()
}
/** "Chrome on Linux" from a user agent. */
function device(agent: string) {
  const browser = /Edg\//.test(agent) ? 'Edge' : /Firefox\//.test(agent) ? 'Firefox' : /Chrome\//.test(agent) ? 'Chrome' : /Safari\//.test(agent) ? 'Safari' : /^git\//.test(agent) ? 'git' : 'A browser'
  const os = /Android/.test(agent) ? 'Android' : /iPhone|iPad/.test(agent) ? 'iOS' : /Mac OS X/.test(agent) ? 'macOS' : /Windows/.test(agent) ? 'Windows' : /Linux/.test(agent) ? 'Linux' : ''
  return os ? `${browser} on ${os}` : browser
}

const password = reactive({ current: '', password: '' })
async function changePassword() {
  try {
    await $fetch('/api/me/password', { method: 'PUT', body: password })
    Object.assign(password, { current: '', password: '' })
    saved('Password changed; other devices are signed out')
    await refreshSessions()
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
    saved('Two-factor sign-in is on. git over HTTP now needs an access token instead of the password.')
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
  <div class="page-container py-6 flex flex-col gap-4 max-w-[56rem]">
    <h1 class="text-headline-small">
      Settings
    </h1>
    <v-snackbar :model-value="!!notice" :color="notice?.type" timeout="5000" @update:model-value="notice = undefined">
      {{ notice?.text }}
    </v-snackbar>
    <v-tabs v-model="tab" inset color="primary" density="compact" class="self-start max-w-full">
      <v-tab value="profile" :prepend-icon="mdiAccountOutline" text="Profile" />
      <v-tab value="security" :prepend-icon="mdiShieldLockOutline" text="Security" />
      <v-tab value="tokens" :prepend-icon="mdiKeyOutline" text="Tokens" />
    </v-tabs>

    <template v-if="tab === 'profile'">
      <v-card variant="outlined" class="border-outline-variant" title="Profile" :subtitle="`@${user?.name}`">
        <v-form class="flex flex-col gap-3 px-4 pb-4" @submit.prevent="saveProfile">
          <div class="flex flex-wrap items-center gap-4">
            <user-avatar :name="user!.name" :size="72" :tooltip="false" />
            <div class="flex flex-col gap-1">
              <div class="flex gap-2">
                <v-btn :prepend-icon="mdiCameraOutline" variant="tonal" color="primary" text="Upload picture" @click="avatarInput?.click()" />
                <v-btn v-if="avatars?.[user!.name]" variant="text" text="Remove" @click="removeAvatar" />
              </div>
              <span class="text-body-small text-medium-emphasis">Without one, your initials show on a colour of your own.</span>
            </div>
            <input ref="avatarInput" type="file" accept="image/*" hidden @change="uploadAvatar">
          </div>
          <div class="grid gap-3 sm:grid-cols-2">
            <v-text-field v-model="profile.fullName" label="Full name" hide-details />
            <v-text-field v-model="profile.email" label="Email" type="email" hide-details />
          </div>
          <h3 class="text-title-small mt-2">
            Dates and times
          </h3>
          <div class="grid gap-3 sm:grid-cols-3">
            <v-autocomplete v-model="profile.timezone" :items="TIMEZONES" label="Time zone" :placeholder="`Browser (${dates.timezone})`" persistent-placeholder clearable hide-details />
            <v-select v-model="profile.dateFormat" :items="[...DATE_FORMATS]" label="Date" hide-details />
            <v-select v-model="profile.timeFormat" :items="[...TIME_FORMATS]" label="Time" hide-details />
          </div>
          <p class="text-body-medium text-medium-emphasis">
            Now: <b>{{ preview }}</b>
          </p>
          <v-btn type="submit" color="primary" class="self-start" text="Save" />
        </v-form>
      </v-card>
    </template>

    <template v-if="tab === 'security'">
      <v-card variant="outlined" class="border-outline-variant" title="Where you're signed in">
        <template #append>
          <v-btn v-if="(sessions?.length ?? 0) > 1" variant="outlined" color="error" size="small" text="Sign out all others" @click="signOut('others')" />
        </template>
        <v-list class="py-0">
          <v-list-item
            v-for="s in sessions" :key="s.id" :prepend-icon="/Android|iPhone|iPad/.test(s.userAgent) ? mdiCellphone : mdiLaptop" :title="device(s.userAgent)"
            :subtitle="`${s.ip || 'unknown address'} · signed in ${s.createdAt ? dates.datetime(s.createdAt) : 'earlier'} · active ${s.lastSeenAt ? dates.ago(s.lastSeenAt) : '—'}`"
            class="hairline-b"
          >
            <template #append>
              <v-chip v-if="s.current" color="success" size="small" variant="tonal" text="This device" />
              <v-btn v-else variant="text" color="error" size="small" text="Sign out" @click="signOut(s.id)" />
            </template>
          </v-list-item>
        </v-list>
      </v-card>

      <v-card variant="outlined" class="border-outline-variant" title="Two-factor sign-in">
        <div class="flex flex-col gap-3 px-4 pb-4">
          <template v-if="totp?.enabled">
            <v-alert type="success" variant="tonal" :icon="mdiShieldCheckOutline" text="On: signing in asks for a code from your authenticator app." />
            <v-form class="flex flex-wrap gap-2" @submit.prevent="disableTotp">
              <v-text-field v-model="disablePassword" type="password" label="Your password, to turn it off" hide-details density="compact" class="min-w-56" />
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
              <div class="flex flex-col gap-2 min-w-0">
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
    </template>

    <v-card v-if="tab === 'tokens'" variant="outlined" class="border-outline-variant" title="Access tokens" subtitle="Use one as the password for git over HTTP, or for API clients.">
      <div class="flex flex-col gap-3 px-4 pb-4">
        <v-alert v-if="newToken" type="success" variant="tonal" title="Copy your new token now: it won't be shown again">
          <div class="flex items-center gap-2 mt-2">
            <code class="font-code break-all">{{ newToken }}</code>
            <v-btn :icon="mdiContentCopy" size="small" variant="text" aria-label="Copy token" @click="copy(newToken)" />
          </div>
        </v-alert>
        <v-list v-if="tokens?.length" density="compact" class="py-0">
          <v-list-item v-for="t in tokens" :key="t.id" :prepend-icon="mdiKeyOutline" :title="t.name" :subtitle="`Created ${dates.ago(t.createdAt)} · ${t.lastUsedAt ? `last used ${dates.ago(t.lastUsedAt)}` : 'never used'}`">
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
  </div>
</template>
