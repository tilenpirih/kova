<script setup lang="ts">
import { mdiAccountOutline, mdiCameraOutline, mdiCellphone, mdiContentCopy, mdiDeleteOutline, mdiKeyChainVariant, mdiKeyOutline, mdiLaptop, mdiShieldCheckOutline, mdiShieldLockOutline } from '@mdi/js'
import { renderSVG } from 'uqr'

definePageMeta({ middleware: 'auth' })
useHead({ title: 'Settings' })
const user = useUser()
const dates = useDates()
const route = useRoute()
const router = useRouter()
const tab = computed({ get: () => String(route.query.tab ?? 'profile'), set: t => router.replace({ query: { tab: t } }) })

// Profile and how dates and times show. Saved, the page reloads its user so every date follows at once.
const TIMEZONES = Intl.supportedValuesOf('timeZone')
const profile = reactive({
  fullName: user.value!.fullName,
  email: user.value!.email,
  timezone: user.value!.timezone,
  dateFormat: (user.value!.dateFormat ?? dates.dateFormat) as typeof DATE_FORMATS[number],
  timeFormat: (user.value!.timeFormat ?? dates.timeFormat) as typeof TIME_FORMATS[number]['value'],
  emailNotifications: user.value!.emailNotifications,
})
const site = useSite()
const preview = computed(() => dates.local().tz(profile.timezone ?? dates.timezone).format(`${profile.dateFormat} ${profile.timeFormat}`))
async function saveProfile() {
  try {
    await $fetch('/api/me', { method: 'PATCH', body: profile })
    user.value = { ...user.value!, ...profile }
    toast.success('Saved')
  }
  catch (e) {
    toast.error(e)
  }
}

// Your own theme, over the site's: shown at once, kept as you pick.
const vuetifyTheme = useTheme()
async function setTheme(theme: string | null) {
  user.value = { ...user.value!, theme }
  applyBrand(vuetifyTheme, site.value, theme)
  await $fetch('/api/me', { method: 'PATCH', body: { theme } }).catch(toast.error)
}

// Profile picture: picked, cropped in <image-cropper>, uploaded.
const { data: avatars } = useNuxtData<Record<string, string>>('avatars')
const avatarInput = ref<HTMLInputElement>()
const avatarFile = ref<File>()
const uploading = ref(false)
function pickAvatar(event: Event) {
  const input = event.target as HTMLInputElement
  avatarFile.value = input.files?.[0]
  input.value = ''
}
async function uploadAvatar(picture: Blob) {
  uploading.value = true
  try {
    const form = new FormData()
    form.append('avatar', picture, 'avatar')
    await $fetch('/api/me/avatar', { method: 'POST', body: form })
    await refreshNuxtData('avatars')
    avatarFile.value = undefined
    toast.success('Picture saved')
  }
  catch (e) {
    toast.error(e)
  }
  finally {
    uploading.value = false
  }
}
async function removeAvatar() {
  await $fetch('/api/me/avatar', { method: 'DELETE' }).catch(toast.error)
  await refreshNuxtData('avatars')
}

// Personal access tokens: for git over HTTP (instead of the password) and API clients.
const { data: tokens, refresh: refreshTokens } = await useFetch('/api/me/tokens')
const { copy } = useClipboard()
const origin = useRequestURL({ xForwardedHost: true, xForwardedProto: true }).origin
const tokenName = ref('')
const newToken = ref('')
const mcpCommand = computed(() => `claude mcp add --transport http kova ${origin}/api/mcp --header "Authorization: Bearer ${newToken.value}"`)
async function createToken() {
  try {
    newToken.value = (await $fetch<{ token: string }>('/api/me/tokens', { method: 'POST', body: { name: tokenName.value } })).token
    tokenName.value = ''
    await refreshTokens()
  }
  catch (e) {
    toast.error(e)
  }
}
async function deleteToken(id: number) {
  await $fetch(`/api/me/tokens/${id}`, { method: 'DELETE' }).catch(toast.error)
  await refreshTokens()
}

// SSH keys, for git over SSH: the line from ~/.ssh/id_ed25519.pub.
const { data: keys, refresh: refreshKeys } = await useFetch('/api/me/keys')
const newKey = reactive({ name: '', key: '' })
async function addKey() {
  try {
    const { fingerprint } = await $fetch<{ fingerprint: string }>('/api/me/keys', { method: 'POST', body: newKey })
    Object.assign(newKey, { name: '', key: '' })
    toast.success(`Key added: ${fingerprint}`)
    await refreshKeys()
  }
  catch (e) {
    toast.error(e)
  }
}
async function deleteKey(id: number) {
  await $fetch(`/api/me/keys/${id}`, { method: 'DELETE' }).catch(toast.error)
  await refreshKeys()
}

// Where this account is signed in.
const { data: sessions, refresh: refreshSessions } = await useFetch('/api/me/sessions')
async function signOut(id: number | 'others') {
  await $fetch(`/api/me/sessions/${id}`, { method: 'DELETE' }).catch(toast.error)
  await refreshSessions()
}
/** "Chrome on Linux" from a user agent. */
function device(agent: string) {
  const browser = /Edg\//.test(agent) ? 'Edge' : /Firefox\//.test(agent) ? 'Firefox' : /Chrome\//.test(agent) ? 'Chrome' : /Safari\//.test(agent) ? 'Safari' : /^git\//.test(agent) ? 'git' : 'A browser'
  const os = /Android/.test(agent) ? 'Android' : /iPhone|iPad/.test(agent) ? 'iOS' : /Mac OS X/.test(agent) ? 'macOS' : /Windows/.test(agent) ? 'Windows' : /Linux/.test(agent) ? 'Linux' : ''
  return os ? `${browser} on ${os}` : browser
}

// Accounts elsewhere that sign you in (GitHub, Google …); connecting one goes there and back (?error= if it failed).
const { data: identities, refresh: refreshIdentities } = await useFetch('/api/me/identities')
async function disconnect(provider: string) {
  await $fetch('/api/me/identities', { method: 'DELETE', body: { provider } }).catch(toast.error)
  await refreshIdentities()
}

const password = reactive({ current: '', password: '' })
async function changePassword() {
  try {
    await $fetch('/api/me/password', { method: 'PUT', body: password })
    Object.assign(password, { current: '', password: '' })
    toast.success('Password saved; other devices are signed out')
    await Promise.all([refreshSessions(), refreshIdentities()])
  }
  catch (e) {
    toast.error(e)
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
    toast.success('Two-factor sign-in is on. git over HTTP now needs an access token instead of the password.')
    await refreshTotp()
  }
  catch (e) {
    toast.error(e)
  }
}
async function disableTotp() {
  try {
    await $fetch('/api/me/totp', { method: 'DELETE', body: { password: disablePassword.value } })
    disablePassword.value = ''
    await refreshTotp()
  }
  catch (e) {
    toast.error(e)
  }
}
</script>

<template>
  <div class="page-container py-6 flex flex-col gap-4 max-w-[56rem]">
    <h1 class="text-headline-small">
      Settings
    </h1>
    <v-tabs v-model="tab" color="primary" density="compact" class="hairline-b">
      <v-tab value="profile" :prepend-icon="mdiAccountOutline" text="Profile" />
      <v-tab value="security" :prepend-icon="mdiShieldLockOutline" text="Security" />
      <v-tab value="tokens" :prepend-icon="mdiKeyOutline" text="Tokens" />
      <v-tab value="keys" :prepend-icon="mdiKeyChainVariant" text="SSH keys" />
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
            <input ref="avatarInput" type="file" accept="image/*" hidden @change="pickAvatar">
            <lazy-image-cropper v-if="avatarFile" :file="avatarFile" title="Your picture" :loading="uploading" @save="uploadAvatar" @cancel="avatarFile = undefined" />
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
          <template v-if="site.mail">
            <h3 class="text-title-small mt-2">
              Notifications
            </h3>
            <v-switch
              v-model="profile.emailNotifications" color="primary" hide-details
              label="Email them to me too: mentions, assignments, and news in what I opened, commented on or watch"
            />
          </template>
          <v-btn type="submit" color="primary" class="self-start" text="Save" />
        </v-form>
      </v-card>
      <v-card variant="outlined" class="border-outline-variant" title="Theme" subtitle="Yours only: everyone else sees the site's. Light, dark or automatic is in the account menu.">
        <div class="px-4 pb-4">
          <theme-picker :model-value="user!.theme" :inherit="site" @update:model-value="setTheme" />
        </div>
      </v-card>
    </template>

    <template v-if="tab === 'security'">
      <v-card variant="outlined" class="border-outline-variant" title="Where you're signed in">
        <template #append>
          <v-btn v-if="(sessions?.length ?? 0) > 1" variant="outlined" color="error" size="small" text="Sign out all others" @click="signOut('others')" />
        </template>
        <v-list class="py-0">
          <v-list-item
            v-for="s in sessions" :key="s.id" :prepend-icon="/Android|iPhone|iPad/.test(s.userAgent) ? mdiCellphone : mdiLaptop" :title="device(s.userAgent)" lines="three"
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

      <v-card
        v-if="identities && (identities.identities.length || identities.providers.length)" variant="outlined" class="border-outline-variant"
        title="Accounts elsewhere" subtitle="Sign in here with these too."
      >
        <v-alert v-if="route.query.error" type="error" variant="tonal" density="compact" class="mx-4 mb-2" :text="String(route.query.error)" />
        <v-list v-if="identities.identities.length" class="py-0">
          <v-list-item
            v-for="i in identities.identities" :key="i.provider" :title="i.name" :subtitle="`${i.login} · connected ${dates.date(i.createdAt)}`"
            class="hairline-b"
          >
            <template #append>
              <v-btn variant="text" color="error" size="small" text="Disconnect" @click="disconnect(i.provider)" />
            </template>
          </v-list-item>
        </v-list>
        <div v-if="identities.providers.length" class="flex flex-wrap gap-2 p-4">
          <v-btn v-for="p in identities.providers" :key="p.id" :href="`/api/auth/oauth/${p.id}?link=1`" variant="outlined" :text="`Connect ${p.name}`" />
        </div>
      </v-card>

      <v-card variant="outlined" class="border-outline-variant" :title="identities?.hasPassword === false ? 'Set a password' : 'Password'">
        <v-form class="flex flex-col gap-3 px-4 pb-4 max-w-100" @submit.prevent="changePassword">
          <v-text-field v-if="identities?.hasPassword !== false" v-model="password.current" type="password" label="Current password" autocomplete="current-password" />
          <v-text-field v-model="password.password" type="password" label="New password" hint="At least 8 characters" autocomplete="new-password" />
          <v-btn type="submit" color="primary" class="self-start" :text="identities?.hasPassword === false ? 'Set password' : 'Change password'" />
        </v-form>
      </v-card>
    </template>

    <v-card v-if="tab === 'keys'" variant="outlined" class="border-outline-variant" title="SSH keys" subtitle="Clone and push over SSH with one of these, no password asked.">
      <div class="flex flex-col gap-3 px-4 pb-4">
        <v-list v-if="keys?.length" density="compact" class="py-0">
          <v-list-item
            v-for="k in keys" :key="k.id" :prepend-icon="mdiKeyChainVariant" :title="k.name" lines="three"
            :subtitle="`${k.type} · ${k.fingerprint} · added ${dates.ago(k.createdAt)} · ${k.lastUsedAt ? `last used ${dates.ago(k.lastUsedAt)}` : 'never used'}`"
          >
            <template #append>
              <v-btn :icon="mdiDeleteOutline" variant="text" size="small" :aria-label="`Delete ${k.name}`" @click="deleteKey(k.id)" />
            </template>
          </v-list-item>
        </v-list>
        <v-form class="flex flex-col gap-2" @submit.prevent="addKey">
          <v-textarea
            v-model="newKey.key" label="Public key" placeholder="ssh-ed25519 AAAA… you@laptop" rows="3" auto-grow class="font-code"
            hint="The line from ~/.ssh/id_ed25519.pub; ssh-keygen -t ed25519 makes one." persistent-hint
          />
          <div class="flex flex-wrap gap-2">
            <v-text-field v-model="newKey.name" label="Name (else the key's comment)" density="compact" hide-details class="min-w-56" />
            <v-btn type="submit" color="primary" :disabled="!newKey.key.trim()" text="Add key" />
          </div>
        </v-form>
      </div>
    </v-card>

    <v-card v-if="tab === 'tokens'" variant="outlined" class="border-outline-variant" title="Access tokens" subtitle="Use one as the password for git over HTTP, for API clients or for AI assistants (MCP).">
      <div class="flex flex-col gap-3 px-4 pb-4">
        <v-alert v-if="newToken" type="success" variant="tonal" title="Copy your new token now: it won't be shown again">
          <div class="flex items-center gap-2 mt-2">
            <code class="font-code break-all">{{ newToken }}</code>
            <v-btn :icon="mdiContentCopy" size="small" variant="text" aria-label="Copy token" @click="copy(newToken)" />
          </div>
          <div class="mt-3 text-body-small">
            For an AI assistant (MCP), e.g. Claude Code:
          </div>
          <div class="flex items-center gap-2">
            <code class="font-code break-all text-body-small">{{ mcpCommand }}</code>
            <v-btn :icon="mdiContentCopy" size="small" variant="text" aria-label="Copy MCP command" @click="copy(mcpCommand)" />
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
