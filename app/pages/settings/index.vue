<script setup lang="ts">
import type { PublicKeyCredentialCreationOptionsJSON } from '@simplewebauthn/browser'
import type { TimeFormat } from '~/stores/dates'
import { mdiAccountOutline, mdiCameraOutline, mdiCellphone, mdiContentCopy, mdiDeleteOutline, mdiFingerprint, mdiKeyChainVariant, mdiKeyOutline, mdiLaptop, mdiShieldCheckOutline, mdiShieldLockOutline } from '@mdi/js'
import { browserSupportsWebAuthn, startRegistration } from '@simplewebauthn/browser'
import { renderSVG } from 'uqr'

const { t } = useI18n({ useScope: 'local' })
const { t: tg } = useI18n({ useScope: 'global' })

definePageMeta({ middleware: 'auth' })
useHead({ title: tg('Settings') })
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
  timeFormat: (user.value!.timeFormat ?? dates.timeFormat) as TimeFormat,
  emailNotifications: user.value!.emailNotifications,
})
const site = useSite()
const preview = computed(() => dates.local(undefined, profile.timezone ?? dates.timezone).format(`${profile.dateFormat} ${profile.timeFormat}`))
async function saveProfile() {
  try {
    await $fetch('/api/me', { method: 'PATCH', body: profile })
    user.value = { ...user.value!, ...profile }
    toast.success(tg('Saved'))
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
    toast.success(t('Picture saved'))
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
const mcpCommand = computed(() => `claude mcp add --transport http kova ${origin}/api/mcp --header "Authorization: Bearer ${newToken.value}"`) // i18n: a header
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
    toast.success(t('Key added: {fingerprint}', { fingerprint }))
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
  const browser = /Edg\//.test(agent) ? 'Edge' : /Firefox\//.test(agent) ? 'Firefox' : /Chrome\//.test(agent) ? 'Chrome' : /Safari\//.test(agent) ? 'Safari' : /^git\//.test(agent) ? 'git' : t('A browser')
  const os = /Android/.test(agent) ? 'Android' : /iPhone|iPad/.test(agent) ? 'iOS' : /Mac OS X/.test(agent) ? 'macOS' : /Windows/.test(agent) ? 'Windows' : /Linux/.test(agent) ? 'Linux' : ''
  return os ? t('{browser} on {os}', { browser, os }) : browser
}

// Accounts elsewhere that sign you in (GitHub, Google …); connecting one goes there and back (?error= if it failed).
const { data: identities, refresh: refreshIdentities } = await useFetch('/api/me/identities')
async function disconnect(provider: string) {
  await $fetch('/api/me/identities', { method: 'DELETE', body: { provider } }).catch(toast.error)
  await refreshIdentities()
}

// Passkeys: signing in with the device's own lock (fingerprint, face, PIN) instead of a password and code.
const { data: passkeys, refresh: refreshPasskeys } = await useFetch('/api/me/passkeys')
const passkeySupport = ref<boolean>() // known only in the browser
onMounted(() => passkeySupport.value = browserSupportsWebAuthn())
const passkeyName = ref('')
const addingPasskey = ref(false)
async function addPasskey() {
  addingPasskey.value = true
  try {
    const optionsJSON = await $fetch<PublicKeyCredentialCreationOptionsJSON>('/api/me/passkeys/options', { method: 'POST' })
    const response = await startRegistration({ optionsJSON })
    await $fetch('/api/me/passkeys', { method: 'POST', body: { response, name: passkeyName.value } })
    passkeyName.value = ''
    toast.success(t('Passkey added: sign in with it next time'))
    await Promise.all([refreshPasskeys(), refreshIdentities()])
  }
  catch (e) {
    // The device has one for this account already (the server listed them), or the dialog was closed.
    if ((e as Error).name === 'InvalidStateError')
      toast.info(t('This device has a passkey for your account already'))
    else if (!['AbortError', 'NotAllowedError'].includes((e as Error).name))
      toast.error(e)
  }
  finally {
    addingPasskey.value = false
  }
}
async function removePasskey(id: number) {
  await $fetch(`/api/me/passkeys/${id}`, { method: 'DELETE' }).catch(toast.error)
  await refreshPasskeys()
}

const password = reactive({ current: '', password: '' })
async function changePassword() {
  try {
    await $fetch('/api/me/password', { method: 'PUT', body: password })
    Object.assign(password, { current: '', password: '' })
    toast.success(t('Password saved; other devices are signed out'))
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
    toast.success(t('Two-factor sign-in is on. git over HTTP now needs an access token instead of the password.'))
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
  <div class="page-narrow py-6 flex flex-col gap-4">
    <h1 class="text-headline-small">
      {{ tg('Settings') }}
    </h1>
    <v-tabs v-model="tab" color="primary" density="compact" class="hairline-b">
      <v-tab value="profile" :prepend-icon="mdiAccountOutline" :text="t('Profile')" />
      <v-tab value="security" :prepend-icon="mdiShieldLockOutline" :text="t('Security')" />
      <v-tab value="tokens" :prepend-icon="mdiKeyOutline" :text="t('Tokens')" />
      <v-tab value="keys" :prepend-icon="mdiKeyChainVariant" :text="t('SSH keys')" />
    </v-tabs>

    <template v-if="tab === 'profile'">
      <v-card variant="outlined" class="border-outline-variant" :title="t('Profile')" :subtitle="`@${user?.name}`">
        <v-form class="flex flex-col gap-3 px-4 pb-4" @submit.prevent="saveProfile">
          <div class="flex flex-wrap items-center gap-4">
            <user-avatar :name="user!.name" :size="72" :tooltip="false" />
            <div class="flex flex-col gap-1">
              <div class="flex gap-2">
                <v-btn :prepend-icon="mdiCameraOutline" variant="tonal" color="primary" :text="t('Upload picture')" @click="avatarInput?.click()" />
                <v-btn v-if="avatars?.[user!.name]" variant="text" :text="t('Remove')" @click="removeAvatar" />
              </div>
              <span class="text-body-small text-medium-emphasis">{{ t('Without one, your initials show on a colour of your own.') }}</span>
            </div>
            <input ref="avatarInput" type="file" accept="image/*" hidden @change="pickAvatar">
            <lazy-image-cropper v-if="avatarFile" :file="avatarFile" :title="t('Your picture')" :loading="uploading" @save="uploadAvatar" @cancel="avatarFile = undefined" />
          </div>
          <div class="grid gap-3 sm:grid-cols-2">
            <v-text-field v-model="profile.fullName" :label="t('Full name')" hide-details />
            <v-text-field v-model="profile.email" :label="tg('Email')" type="email" hide-details />
          </div>
          <h3 class="text-title-small mt-2">
            {{ t('Dates and times') }}
          </h3>
          <div class="grid gap-3 sm:grid-cols-3">
            <v-autocomplete v-model="profile.timezone" :items="TIMEZONES" :label="t('Time zone')" :placeholder="t('Browser ({timezone})', { timezone: dates.timezone })" persistent-placeholder clearable hide-details />
            <v-select v-model="profile.dateFormat" :items="[...DATE_FORMATS]" :label="t('Date')" hide-details />
            <v-select v-model="profile.timeFormat" :items="timeFormats()" :label="tg('Time')" hide-details />
          </div>
          <p class="text-body-medium text-medium-emphasis">
            <i18n-t tag="span" scope="global" keypath="Now: {preview}">
              <template #preview>
                <b>{{ preview }}</b>
              </template>
            </i18n-t>
          </p>
          <h3 class="text-title-small mt-2">
            {{ tg('Notifications') }}
          </h3>
          <v-switch
            v-if="site.mail" v-model="profile.emailNotifications" color="primary" hide-details
            :label="t('Email them to me too: mentions, assignments, and news in what I opened, commented on or watch')"
          />
          <push-switch />
          <v-btn type="submit" color="primary" class="self-start" :text="tg('Save')" />
        </v-form>
      </v-card>
      <v-card variant="outlined" class="border-outline-variant" :title="t('Theme')" :subtitle="t('Yours only: everyone else sees the site\'s. Light, dark or automatic is in the account menu.')">
        <div class="px-4 pb-4">
          <theme-picker :model-value="user!.theme" :inherit="site" @update:model-value="setTheme" />
        </div>
      </v-card>
    </template>

    <template v-if="tab === 'security'">
      <v-card variant="outlined" class="border-outline-variant" :title="t('Where you\'re signed in')">
        <template #append>
          <v-btn v-if="(sessions?.length ?? 0) > 1" variant="outlined" color="error" size="small" :text="t('Sign out all others')" @click="signOut('others')" />
        </template>
        <v-list class="py-0">
          <v-list-item
            v-for="s in sessions" :key="s.id" :prepend-icon="/Android|iPhone|iPad/.test(s.userAgent) ? mdiCellphone : mdiLaptop" :title="device(s.userAgent)" lines="three"
            :subtitle="[s.ip || t('unknown address'), s.createdAt ? t('signed in {when}', { when: dates.datetime(s.createdAt) }) : t('signed in earlier'), t('active {when}', { when: s.lastSeenAt ? dates.ago(s.lastSeenAt) : '—' })].join(' · ')"
            class="hairline-b"
          >
            <template #append>
              <v-chip v-if="s.current" color="success" size="small" variant="tonal" :text="t('This device')" />
              <v-btn v-else variant="text" color="error" size="small" :text="t('Sign out')" @click="signOut(s.id)" />
            </template>
          </v-list-item>
        </v-list>
      </v-card>

      <v-card variant="outlined" class="border-outline-variant" :title="t('Passkeys')" :subtitle="t('Sign in with your fingerprint, face or device PIN: no password, no code.')">
        <v-list v-if="passkeys?.length" class="py-0">
          <v-list-item
            v-for="p in passkeys" :key="p.id" :prepend-icon="mdiFingerprint" :title="p.name" lines="two" class="hairline-b"
            :subtitle="p.lastUsedAt ? t('Added {added} · last used {used}', { added: dates.date(p.createdAt), used: dates.ago(p.lastUsedAt) }) : t('Added {added} · not used yet', { added: dates.date(p.createdAt) })"
          >
            <template #append>
              <v-chip v-if="p.backedUp" size="small" variant="tonal" class="mr-2" :text="t('Synced')" />
              <v-btn variant="text" color="error" size="small" :text="t('Remove')" @click="removePasskey(p.id)" />
            </template>
          </v-list-item>
        </v-list>
        <v-form v-if="passkeySupport" class="flex flex-wrap gap-2 p-4" @submit.prevent="addPasskey">
          <v-text-field v-model="passkeyName" :label="t('Name (optional)')" :placeholder="t('Work laptop')" maxlength="60" hide-details density="compact" class="min-w-48 flex-1" />
          <v-btn type="submit" :prepend-icon="mdiFingerprint" color="primary" :loading="addingPasskey" :text="t('Add a passkey')" />
        </v-form>
        <p v-else-if="passkeySupport === false" class="text-body-medium text-medium-emphasis px-4 pb-4">
          {{ t('This browser can\'t make passkeys.') }}
        </p>
      </v-card>

      <v-card variant="outlined" class="border-outline-variant" :title="t('Two-factor sign-in')">
        <div class="flex flex-col gap-3 px-4 pb-4">
          <template v-if="totp?.enabled">
            <v-alert type="success" variant="tonal" :icon="mdiShieldCheckOutline" :text="t('On: signing in asks for a code from your authenticator app.')" />
            <v-form class="flex flex-wrap gap-2" @submit.prevent="disableTotp">
              <v-password-input v-model="disablePassword" :label="t('Your password, to turn it off')" hide-details density="compact" class="min-w-56" />
              <v-btn type="submit" variant="outlined" color="error" :text="t('Turn off')" />
            </v-form>
          </template>
          <template v-else-if="totp">
            <p class="text-body-medium">
              {{ t('Scan this with an authenticator app (Google Authenticator, 1Password, Aegis …), then type the code it shows.') }}
            </p>
            <div class="flex flex-wrap gap-4 items-center">
              <!-- eslint-disable-next-line vue/no-v-html -- an SVG uqr drew from our own otpauth: URI -->
              <div class="w-44 h-44 bg-white rounded-lg p-1" v-html="qr" />
              <div class="flex flex-col gap-2 min-w-0">
                <span class="text-body-small text-medium-emphasis">{{ t('Or enter the key:') }}</span>
                <code class="font-code text-body-medium break-all">{{ totp.secret }}</code>
                <v-form class="flex gap-2 mt-2" @submit.prevent="enableTotp">
                  <v-text-field v-model="code" :label="t('6-digit code')" inputmode="numeric" maxlength="6" hide-details density="compact" class="w-40" />
                  <v-btn type="submit" color="primary" :disabled="code.length < 6" :text="t('Turn on')" />
                </v-form>
              </div>
            </div>
          </template>
        </div>
      </v-card>

      <v-card
        v-if="identities && (identities.identities.length || identities.providers.length)" variant="outlined" class="border-outline-variant"
        :title="t('Accounts elsewhere')" :subtitle="t('Sign in here with these too.')"
      >
        <v-alert v-if="route.query.error" type="error" variant="tonal" density="compact" class="mx-4 mb-2" :text="String(route.query.error)" />
        <v-list v-if="identities.identities.length" class="py-0">
          <v-list-item
            v-for="i in identities.identities" :key="i.provider" :title="i.name" :subtitle="[i.login, t('connected {date}', { date: dates.date(i.createdAt) })].join(' · ')"
            class="hairline-b"
          >
            <template #append>
              <v-btn variant="text" color="error" size="small" :text="t('Disconnect')" @click="disconnect(i.provider)" />
            </template>
          </v-list-item>
        </v-list>
        <div v-if="identities.providers.length" class="flex flex-wrap gap-2 p-4">
          <v-btn v-for="p in identities.providers" :key="p.id" :href="`/api/auth/oauth/${p.id}?link=1`" variant="outlined" :text="t('Connect {name}', { name: p.name })" />
        </div>
      </v-card>

      <v-card variant="outlined" class="border-outline-variant" :title="identities?.hasPassword === false ? t('Set a password') : tg('Password')">
        <v-form class="flex flex-col gap-3 px-4 pb-4 max-w-100" @submit.prevent="changePassword">
          <v-password-input v-if="identities?.hasPassword !== false" v-model="password.current" :label="t('Current password')" autocomplete="current-password" />
          <v-password-input v-model="password.password" :label="t('New password')" :hint="tg('At least 8 characters')" autocomplete="new-password" />
          <v-btn type="submit" color="primary" class="self-start" :text="identities?.hasPassword === false ? t('Set password') : t('Change password')" />
        </v-form>
      </v-card>

      <v-card variant="outlined" class="border-outline-variant" :title="t('Security log')" :subtitle="t('Sign-ins to your account, failed ones too, and changes to how you sign in.')">
        <div class="px-4 pb-4">
          <audit-log url="/api/me/audit" />
        </div>
      </v-card>
    </template>

    <v-card v-if="tab === 'keys'" variant="outlined" class="border-outline-variant" :title="t('SSH keys')" :subtitle="t('Clone and push over SSH with one of these, no password asked.')">
      <div class="flex flex-col gap-3 px-4 pb-4">
        <v-list v-if="keys?.length" density="compact" class="py-0">
          <v-list-item
            v-for="k in keys" :key="k.id" :prepend-icon="mdiKeyChainVariant" :title="k.name" lines="three"
            :subtitle="[k.type, k.fingerprint, t('added {when}', { when: dates.ago(k.createdAt) }), k.lastUsedAt ? t('last used {when}', { when: dates.ago(k.lastUsedAt) }) : t('never used')].join(' · ')"
          >
            <template #append>
              <v-btn :icon="mdiDeleteOutline" variant="text" size="small" :aria-label="tg('Delete {name}', { name: k.name })" @click="deleteKey(k.id)" />
            </template>
          </v-list-item>
        </v-list>
        <v-form class="flex flex-col gap-2" @submit.prevent="addKey">
          <v-textarea
            v-model="newKey.key" :label="t('Public key')" :placeholder="t('ssh-ed25519 AAAA… you{\'@\'}laptop')" rows="3" auto-grow class="font-code"
            :hint="t('The line from ~/.ssh/id_ed25519.pub; ssh-keygen -t ed25519 makes one.')" persistent-hint
          />
          <div class="flex flex-wrap gap-2">
            <v-text-field v-model="newKey.name" :label="t('Name (else the key\'s comment)')" density="compact" hide-details class="min-w-56" />
            <v-btn type="submit" color="primary" :disabled="!newKey.key.trim()" :text="t('Add key')" />
          </div>
        </v-form>
      </div>
    </v-card>

    <v-card v-if="tab === 'tokens'" variant="outlined" class="border-outline-variant" :title="t('Access tokens')" :subtitle="t('Use one as the password for git over HTTP, for API clients or for AI assistants (MCP).')">
      <div class="flex flex-col gap-3 px-4 pb-4">
        <v-alert v-if="newToken" type="success" variant="tonal" :title="t('Copy your new token now: it won\'t be shown again')">
          <div class="flex items-center gap-2 mt-2">
            <code class="font-code break-all">{{ newToken }}</code>
            <v-btn :icon="mdiContentCopy" size="small" variant="text" :aria-label="t('Copy token')" @click="copy(newToken)" />
          </div>
          <div class="mt-3 text-body-small">
            {{ t('For an AI assistant (MCP), e.g. Claude Code:') }}
          </div>
          <div class="flex items-center gap-2">
            <code class="font-code break-all text-body-small">{{ mcpCommand }}</code>
            <v-btn :icon="mdiContentCopy" size="small" variant="text" :aria-label="t('Copy MCP command')" @click="copy(mcpCommand)" />
          </div>
        </v-alert>
        <v-list v-if="tokens?.length" density="compact" class="py-0">
          <v-list-item
            v-for="token in tokens" :key="token.id" :prepend-icon="mdiKeyOutline" :title="token.name"
            :subtitle="token.lastUsedAt ? t('Created {created} · last used {used}', { created: dates.ago(token.createdAt), used: dates.ago(token.lastUsedAt) }) : t('Created {created} · never used', { created: dates.ago(token.createdAt) })"
          >
            <template #append>
              <v-btn :icon="mdiDeleteOutline" variant="text" size="small" :aria-label="tg('Delete {name}', { name: token.name })" @click="deleteToken(token.id)" />
            </template>
          </v-list-item>
        </v-list>
        <v-form class="flex gap-2" @submit.prevent="createToken">
          <v-text-field v-model="tokenName" :label="t('Token name, e.g. laptop')" hide-details density="compact" />
          <v-btn type="submit" color="primary" :disabled="!tokenName" :text="t('Create token')" />
        </v-form>
      </div>
    </v-card>
  </div>
</template>

<i18n lang="json">
{
  "en": {
    "6-digit code": "6-digit code",
    "A browser": "A browser",
    "Access tokens": "Access tokens",
    "Accounts elsewhere": "Accounts elsewhere",
    "Add a passkey": "Add a passkey",
    "Add key": "Add key",
    "Added {added} · last used {used}": "Added {added} · last used {used}",
    "Added {added} · not used yet": "Added {added} · not used yet",
    "Browser ({timezone})": "Browser ({timezone})",
    "Change password": "Change password",
    "Clone and push over SSH with one of these, no password asked.": "Clone and push over SSH with one of these, no password asked.",
    "Connect {name}": "Connect {name}",
    "Copy MCP command": "Copy MCP command",
    "Copy token": "Copy token",
    "Copy your new token now: it won't be shown again": "Copy your new token now: it won't be shown again",
    "Create token": "Create token",
    "Created {created} · last used {used}": "Created {created} · last used {used}",
    "Created {created} · never used": "Created {created} · never used",
    "Current password": "Current password",
    "Date": "Date",
    "Dates and times": "Dates and times",
    "Disconnect": "Disconnect",
    "Email them to me too: mentions, assignments, and news in what I opened, commented on or watch": "Email them to me too: mentions, assignments, and news in what I opened, commented on or watch",
    "For an AI assistant (MCP), e.g. Claude Code:": "For an AI assistant (MCP), e.g. Claude Code:",
    "Full name": "Full name",
    "Key added: {fingerprint}": "Key added: {fingerprint}",
    "Name (else the key's comment)": "Name (else the key's comment)",
    "Name (optional)": "Name (optional)",
    "New password": "New password",
    "On: signing in asks for a code from your authenticator app.": "On: signing in asks for a code from your authenticator app.",
    "Or enter the key:": "Or enter the key:",
    "Passkey added: sign in with it next time": "Passkey added: sign in with it next time",
    "Passkeys": "Passkeys",
    "Password saved; other devices are signed out": "Password saved; other devices are signed out",
    "Picture saved": "Picture saved",
    "Profile": "Profile",
    "Public key": "Public key",
    "Remove": "Remove",
    "SSH keys": "SSH keys",
    "Scan this with an authenticator app (Google Authenticator, 1Password, Aegis …), then type the code it shows.": "Scan this with an authenticator app (Google Authenticator, 1Password, Aegis …), then type the code it shows.",
    "Security": "Security",
    "Security log": "Security log",
    "Set a password": "Set a password",
    "Set password": "Set password",
    "Sign in here with these too.": "Sign in here with these too.",
    "Sign in with your fingerprint, face or device PIN: no password, no code.": "Sign in with your fingerprint, face or device PIN: no password, no code.",
    "Sign out": "Sign out",
    "Sign out all others": "Sign out all others",
    "Sign-ins to your account, failed ones too, and changes to how you sign in.": "Sign-ins to your account, failed ones too, and changes to how you sign in.",
    "Synced": "Synced",
    "The line from ~/.ssh/id_ed25519.pub; ssh-keygen -t ed25519 makes one.": "The line from ~/.ssh/id_ed25519.pub; ssh-keygen -t ed25519 makes one.",
    "Theme": "Theme",
    "This browser can't make passkeys.": "This browser can't make passkeys.",
    "This device": "This device",
    "This device has a passkey for your account already": "This device has a passkey for your account already",
    "Time zone": "Time zone",
    "Token name, e.g. laptop": "Token name, e.g. laptop",
    "Tokens": "Tokens",
    "Turn off": "Turn off",
    "Turn on": "Turn on",
    "Two-factor sign-in": "Two-factor sign-in",
    "Two-factor sign-in is on. git over HTTP now needs an access token instead of the password.": "Two-factor sign-in is on. git over HTTP now needs an access token instead of the password.",
    "Upload picture": "Upload picture",
    "Use one as the password for git over HTTP, for API clients or for AI assistants (MCP).": "Use one as the password for git over HTTP, for API clients or for AI assistants (MCP).",
    "Where you're signed in": "Where you're signed in",
    "Without one, your initials show on a colour of your own.": "Without one, your initials show on a colour of your own.",
    "Work laptop": "Work laptop",
    "Your password, to turn it off": "Your password, to turn it off",
    "Your picture": "Your picture",
    "Yours only: everyone else sees the site's. Light, dark or automatic is in the account menu.": "Yours only: everyone else sees the site's. Light, dark or automatic is in the account menu.",
    "active {when}": "active {when}",
    "added {when}": "added {when}",
    "connected {date}": "connected {date}",
    "last used {when}": "last used {when}",
    "never used": "never used",
    "signed in earlier": "signed in earlier",
    "signed in {when}": "signed in {when}",
    "ssh-ed25519 AAAA… you{'@'}laptop": "ssh-ed25519 AAAA… you{'@'}laptop",
    "unknown address": "unknown address",
    "{browser} on {os}": "{browser} on {os}"
  },
  "sl": {
    "6-digit code": "6-mestna koda",
    "A browser": "Brskalnik",
    "Access tokens": "Žetoni za dostop",
    "Accounts elsewhere": "Računi drugje",
    "Add a passkey": "Dodaj ključ za dostop",
    "Add key": "Dodaj ključ",
    "Added {added} · last used {used}": "Dodan {added} · nazadnje uporabljen {used}",
    "Added {added} · not used yet": "Dodan {added} · še ni bil uporabljen",
    "Browser ({timezone})": "Brskalnik ({timezone})",
    "Change password": "Spremeni geslo",
    "Clone and push over SSH with one of these, no password asked.": "S katerim od teh klonirajte in potiskajte prek SSH, brez gesla.",
    "Connect {name}": "Poveži {name}",
    "Copy MCP command": "Kopiraj ukaz MCP",
    "Copy token": "Kopiraj žeton",
    "Copy your new token now: it won't be shown again": "Kopirajte svoj novi žeton zdaj: znova ne bo prikazan",
    "Create token": "Ustvari žeton",
    "Created {created} · last used {used}": "Ustvarjen {created} · nazadnje uporabljen {used}",
    "Created {created} · never used": "Ustvarjen {created} · nikoli uporabljen",
    "Current password": "Trenutno geslo",
    "Date": "Datum",
    "Dates and times": "Datumi in časi",
    "Disconnect": "Prekini povezavo",
    "Email them to me too: mentions, assignments, and news in what I opened, commented on or watch": "Pošlji mi jih tudi po e-pošti: omembe, dodelitve in novosti v tem, kar sem odprl/-a, komentiral/-a ali spremljam",
    "For an AI assistant (MCP), e.g. Claude Code:": "Za pomočnika UI (MCP), npr. Claude Code:",
    "Full name": "Polno ime",
    "Key added: {fingerprint}": "Ključ dodan: {fingerprint}",
    "Name (else the key's comment)": "Ime (sicer komentar ključa)",
    "Name (optional)": "Ime (neobvezno)",
    "New password": "Novo geslo",
    "On: signing in asks for a code from your authenticator app.": "Vklopljeno: prijava zahteva kodo iz vaše aplikacije za preverjanje pristnosti.",
    "Or enter the key:": "Ali vnesite ključ:",
    "Passkey added: sign in with it next time": "Ključ za dostop dodan: naslednjič se prijavite z njim",
    "Passkeys": "Ključi za dostop",
    "Password saved; other devices are signed out": "Geslo shranjeno; druge naprave so odjavljene",
    "Picture saved": "Slika shranjena",
    "Profile": "Profil",
    "Public key": "Javni ključ",
    "Remove": "Odstrani",
    "SSH keys": "Ključi SSH",
    "Scan this with an authenticator app (Google Authenticator, 1Password, Aegis …), then type the code it shows.": "To skenirajte z aplikacijo za preverjanje pristnosti (Google Authenticator, 1Password, Aegis …), nato vnesite kodo, ki jo prikaže.",
    "Security": "Varnost",
    "Security log": "Varnostni dnevnik",
    "Set a password": "Nastavi geslo",
    "Set password": "Nastavi geslo",
    "Sign in here with these too.": "Tukaj se prijavite tudi s temi.",
    "Sign in with your fingerprint, face or device PIN: no password, no code.": "Prijavite se s prstnim odtisom, obrazom ali kodo PIN naprave: brez gesla, brez kode.",
    "Sign out": "Odjava",
    "Sign out all others": "Odjavi vse druge",
    "Sign-ins to your account, failed ones too, and changes to how you sign in.": "Prijave v vaš račun, tudi neuspele, in spremembe načina prijave.",
    "Synced": "Sinhronizirano",
    "The line from ~/.ssh/id_ed25519.pub; ssh-keygen -t ed25519 makes one.": "Vrstica iz ~/.ssh/id_ed25519.pub; ustvarite jo z ssh-keygen -t ed25519.",
    "Theme": "Tema",
    "This browser can't make passkeys.": "Ta brskalnik ne more ustvariti ključev za dostop.",
    "This device": "Ta naprava",
    "This device has a passkey for your account already": "Ta naprava že ima ključ za dostop do vašega računa",
    "Time zone": "Časovni pas",
    "Token name, e.g. laptop": "Ime žetona, npr. prenosnik",
    "Tokens": "Žetoni",
    "Turn off": "Izklopi",
    "Turn on": "Vklopi",
    "Two-factor sign-in": "Dvostopenjska prijava",
    "Two-factor sign-in is on. git over HTTP now needs an access token instead of the password.": "Dvostopenjska prijava je vklopljena. Git prek HTTP zdaj namesto gesla potrebuje žeton za dostop.",
    "Upload picture": "Naloži sliko",
    "Use one as the password for git over HTTP, for API clients or for AI assistants (MCP).": "Uporabite ga kot geslo za git prek HTTP, za odjemalce API ali za pomočnike UI (MCP).",
    "Where you're signed in": "Kje ste prijavljeni",
    "Without one, your initials show on a colour of your own.": "Brez nje so vaše začetnice prikazane na vaši lastni barvi.",
    "Work laptop": "Službeni prenosnik",
    "Your password, to turn it off": "Vaše geslo, da jo izklopite",
    "Your picture": "Vaša slika",
    "Yours only: everyone else sees the site's. Light, dark or automatic is in the account menu.": "Samo vaša: vsi drugi vidijo temo strani. Svetla, temna ali samodejna je v meniju računa.",
    "active {when}": "dejaven {when}",
    "added {when}": "dodan {when}",
    "connected {date}": "povezano {date}",
    "last used {when}": "nazadnje uporabljen {when}",
    "never used": "nikoli uporabljen",
    "signed in earlier": "prijavljen prej",
    "signed in {when}": "prijavljen {when}",
    "ssh-ed25519 AAAA… you{'@'}laptop": "ssh-ed25519 AAAA … vi{'@'}prenosnik",
    "unknown address": "neznan naslov",
    "{browser} on {os}": "{browser} na {os}"
  }
}
</i18n>
