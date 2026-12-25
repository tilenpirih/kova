<script setup lang="ts">
import type { PublicKeyCredentialCreationOptionsJSON } from '@simplewebauthn/browser'
import type { TokenScope } from '#shared/types/site'
import type { TimeFormat } from '~/stores/dates'
import { mdiCameraOutline, mdiCellphone, mdiContentCopy, mdiDeleteOutline, mdiFingerprint, mdiKeyChainVariant, mdiKeyOutline, mdiLaptop, mdiShieldCheckOutline, mdiShieldLockOutline } from '@mdi/js'
import { browserSupportsWebAuthn, startRegistration } from '@simplewebauthn/browser'
import { renderSVG } from 'uqr'

definePageMeta({ middleware: 'auth' })
useHead({ title: t('Settings') })
const user = useUser()
const dates = useDates()
const route = useRoute()
const SECTIONS = accountSections()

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
    if (!await withPassword(() => $fetch('/api/me', { method: 'PATCH', body: profile })))
      return
    user.value = { ...user.value!, ...profile }
    toast.success(t('Saved'))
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
const { data: tokens, refresh: refreshTokens } = await useLiveFetch('/api/me/tokens')
const { copy } = useClipboard()
const origin = useRequestURL({ xForwardedHost: true, xForwardedProto: true }).origin
const SCOPES = tokenScopes()
const tokenForm = reactive({ name: '', scope: 'all' as TokenScope, days: 365 })
const newToken = ref('')
const mcpCommand = computed(() => `claude mcp add --transport http kova ${origin}/api/mcp --header "Authorization: Bearer ${newToken.value}"`) // i18n: a header
async function createToken() {
  try {
    newToken.value = (await $fetch<{ token: string }>('/api/me/tokens', { method: 'POST', body: { name: tokenForm.name, scope: tokenForm.scope, expiresAt: expiresIn(tokenForm.days) } })).token
    tokenForm.name = ''
    await refreshTokens()
  }
  catch (e) {
    toast.error(e)
  }
}
function tokenLine(token: { scope: TokenScope, createdAt: string, lastUsedAt: string | null, expiresAt: string | null }) {
  return [
    token.scope !== 'all' && SCOPES.find(s => s.value === token.scope)?.title,
    tokenEnd(token.expiresAt, dates.date),
    t('made {when}', { when: dates.ago(token.createdAt) }),
    token.lastUsedAt ? t('used {when}', { when: dates.ago(token.lastUsedAt) }) : t('never used'),
  ].filter(Boolean).join(' · ')
}
async function deleteToken(id: number, name: string) {
  if (!await confirmed({ title: t('Delete {name}?', { name }), text: t('Whatever uses it stops working.'), action: t('Delete') }))
    return
  await $fetch(`/api/me/tokens/${id}`, { method: 'DELETE' }).catch(toast.error)
  await refreshTokens()
}

// SSH keys, for git over SSH: the line from ~/.ssh/id_ed25519.pub.
const { data: keys, refresh: refreshKeys } = await useLiveFetch('/api/me/keys')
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
async function deleteKey(id: number, name: string) {
  if (!await confirmed({ title: t('Delete {name}?', { name }), text: t('Whatever uses it stops working.'), action: t('Delete') }))
    return
  await $fetch(`/api/me/keys/${id}`, { method: 'DELETE' }).catch(toast.error)
  await refreshKeys()
}

// Where this account is signed in.
const { data: sessions, refresh: refreshSessions } = await useLiveFetch('/api/me/sessions')
// The ones used last, or years of them would bury what's below.
const FEW_SESSIONS = 4
const allSessions = ref(false)
async function signOut(id: number | 'others') {
  if (id === 'others' && !await confirmed({ title: t('Sign out everywhere else?'), text: t('Every other device and browser has to sign in again.'), action: t('Sign out') }))
    return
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
const { data: identities, refresh: refreshIdentities } = await useLiveFetch('/api/me/identities')
async function connect(provider: string) {
  try {
    if (await withPassword(() => $fetch('/api/me/confirm')))
      location.assign(`/api/auth/oauth/${provider}?link=1`)
  }
  catch (e) {
    toast.error(e)
  }
}
async function disconnect(provider: string, name: string) {
  if (!await confirmed({ title: t('Disconnect {name}?', { name }), text: t('It won\'t sign you in here any more.'), action: t('Disconnect') }))
    return
  await $fetch('/api/me/identities', { method: 'DELETE', body: { provider } }).catch(toast.error)
  await refreshIdentities()
}

// Passkeys: signing in with the device's own lock (fingerprint, face, PIN) instead of a password and code.
const { data: passkeys, refresh: refreshPasskeys } = await useLiveFetch('/api/me/passkeys')
const passkeySupport = ref<boolean>() // known only in the browser
onMounted(() => passkeySupport.value = browserSupportsWebAuthn())
const passkeyName = ref('')
const addingPasskey = ref(false)
async function addPasskey() {
  addingPasskey.value = true
  try {
    const optionsJSON = await withPassword(() => $fetch<PublicKeyCredentialCreationOptionsJSON>('/api/me/passkeys/options', { method: 'POST' }))
    if (!optionsJSON)
      return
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
async function removePasskey(id: number, name: string) {
  if (!await confirmed({ title: t('Remove {name}?', { name }), text: t('It won\'t sign you in here any more.'), action: t('Remove') }))
    return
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
const { data: totp, refresh: refreshTotp } = await useLiveFetch('/api/me/totp')
const qr = computed(() => totp.value && !totp.value.enabled ? renderSVG(totp.value.uri, { border: 1 }) : '')
const code = ref('')
const disablePassword = ref('')
async function enableTotp() {
  try {
    if (!await withPassword(() => $fetch('/api/me/totp', { method: 'POST', body: { code: code.value } })))
      return
    code.value = ''
    // The site waited for this: everything else opens now.
    if (user.value?.setUpTwoFactor)
      return location.assign('/')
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
  <div class="page-container py-6 flex flex-col gap-4">
    <h1 class="text-headline-small">
      {{ t('Settings') }}
    </h1>
    <section-pages v-slot="{ section }" :sections="SECTIONS" :label="t('Settings')">
      <template v-if="section === 'profile'">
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
              <v-text-field v-model="profile.email" :label="t('Email')" type="email" hide-details />
            </div>
            <h2 class="text-title-small mt-2">
              {{ t('Dates and times') }}
            </h2>
            <div class="grid gap-3 sm:grid-cols-3">
              <v-autocomplete v-model="profile.timezone" :items="TIMEZONES" :label="t('Time zone')" :placeholder="t('Browser ({timezone})', { timezone: dates.timezone })" persistent-placeholder clearable hide-details />
              <v-select v-model="profile.dateFormat" :items="[...DATE_FORMATS]" :label="t('Date')" hide-details />
              <v-select v-model="profile.timeFormat" :items="timeFormats()" :label="t('Time')" hide-details />
            </div>
            <p class="text-body-medium text-medium-emphasis">
              <i18n-t tag="span" keypath="Now: {preview}">
                <template #preview>
                  <b>{{ preview }}</b>
                </template>
              </i18n-t>
            </p>
            <h2 class="text-title-small mt-2">
              {{ t('Notifications') }}
            </h2>
            <v-switch
              v-if="site.mail" v-model="profile.emailNotifications" color="primary" hide-details
              :label="t('Email them to me too: mentions, assignments, and news in what I opened, commented on or watch')"
            />
            <push-switch />
            <v-btn type="submit" color="primary" class="self-start" :text="t('Save')" />
          </v-form>
        </v-card>
        <v-card variant="outlined" class="border-outline-variant" :title="t('Theme')" :subtitle="t('Yours only: everyone else sees the site\'s. Light, dark or automatic is in the account menu.')">
          <div class="px-4 pb-4">
            <theme-picker :model-value="user!.theme" :inherit="site" @update:model-value="setTheme" />
          </div>
        </v-card>
      </template>

      <template v-if="section === 'security'">
        <v-card variant="outlined" class="border-outline-variant" :title="t('Where you\'re signed in')">
          <template #append>
            <v-btn v-if="(sessions?.length ?? 0) > 1" variant="outlined" color="error" size="small" :text="t('Sign out all others')" @click="signOut('others')" />
          </template>
          <v-list class="py-0">
            <v-list-item
              v-for="s in allSessions ? sessions : sessions?.slice(0, FEW_SESSIONS)" :key="s.id" :prepend-icon="/Android|iPhone|iPad/.test(s.userAgent) ? mdiCellphone : mdiLaptop" :title="device(s.userAgent)" lines="three"
              :subtitle="[s.ip || t('unknown address'), s.createdAt ? t('signed in {when}', { when: dates.datetime(s.createdAt) }) : t('signed in earlier'), t('active {when}', { when: s.lastSeenAt ? dates.ago(s.lastSeenAt) : '—' })].join(' · ')"
              class="hairline-b"
            >
              <template #append>
                <v-chip v-if="s.current" color="success" size="small" variant="tonal" :text="t('This device')" />
                <v-btn v-else variant="text" color="error" size="small" :text="t('Sign out')" @click="signOut(s.id)" />
              </template>
            </v-list-item>
          </v-list>
          <v-btn v-if="!allSessions && (sessions?.length ?? 0) > FEW_SESSIONS" variant="text" block :text="t('Show all {count}', { count: sessions!.length })" @click="allSessions = true" />
        </v-card>

        <v-card variant="outlined" class="border-outline-variant" :title="t('Passkeys')" :subtitle="t('Sign in with your fingerprint, face or device PIN: no password, no code.')">
          <v-list v-if="passkeys?.length" class="py-0">
            <v-list-item
              v-for="p in passkeys" :key="p.id" :prepend-icon="mdiFingerprint" :title="p.name" lines="two" class="hairline-b"
              :subtitle="p.lastUsedAt ? t('Added {added} · last used {used}', { added: dates.date(p.createdAt), used: dates.ago(p.lastUsedAt) }) : t('Added {added} · not used yet', { added: dates.date(p.createdAt) })"
            >
              <template #append>
                <v-chip v-if="p.backedUp" size="small" variant="tonal" class="mr-2" :text="t('Synced')" />
                <v-btn variant="text" color="error" size="small" :text="t('Remove')" @click="removePasskey(p.id, p.name)" />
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

        <v-card variant="outlined" class="border-outline-variant" :class="{ '-order-1': user?.setUpTwoFactor }" :title="t('Two-factor sign-in')">
          <div class="flex flex-col gap-3 px-4 pb-4">
            <v-alert v-if="user?.setUpTwoFactor" type="info" variant="tonal" :icon="mdiShieldLockOutline" :text="t('This site asks for two-factor sign-in: set it up here to go on.')" />
            <template v-if="totp?.enabled">
              <v-alert type="success" variant="tonal" :icon="mdiShieldCheckOutline" :text="t('On: signing in asks for a code from your authenticator app.')" />
              <p v-if="site.twoFactor === 'everyone' || (site.twoFactor === 'admins' && user?.isAdmin)" class="text-body-small text-medium-emphasis">
                {{ t('This site asks for it: it stays on') }}.
              </p>
              <v-form v-else class="flex flex-wrap gap-2" @submit.prevent="disableTotp">
                <v-password-input v-model="disablePassword" :label="t('Your password')" hide-details density="compact" class="min-w-56" />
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
                <v-btn variant="text" color="error" size="small" :text="t('Disconnect')" @click="disconnect(i.provider, i.name)" />
              </template>
            </v-list-item>
          </v-list>
          <div v-if="identities.providers.length" class="flex flex-wrap gap-2 p-4">
            <v-btn v-for="p in identities.providers" :key="p.id" variant="outlined" :text="t('Connect {name}', { name: p.name })" @click="connect(p.id)" />
          </div>
        </v-card>

        <v-card variant="outlined" class="border-outline-variant" :title="identities?.hasPassword === false ? t('Set a password') : t('Password')">
          <v-form class="flex flex-col gap-3 px-4 pb-4 max-w-100" @submit.prevent="changePassword">
            <v-password-input v-if="identities?.hasPassword !== false" v-model="password.current" :label="t('Current password')" autocomplete="current-password" />
            <v-password-input v-model="password.password" :label="t('New password')" :hint="t('At least 8 characters')" autocomplete="new-password" />
            <v-btn type="submit" color="primary" class="self-start" :text="identities?.hasPassword === false ? t('Set password') : t('Change password')" />
          </v-form>
        </v-card>

        <v-card variant="outlined" class="border-outline-variant" :title="t('Security log')" :subtitle="t('Sign-ins to your account, failed ones too, and changes to how you sign in.')">
          <div class="px-4 pb-4">
            <audit-log url="/api/me/audit" />
          </div>
        </v-card>
      </template>

      <template v-if="section === 'keys'">
        <v-card variant="outlined" class="border-outline-variant" :title="t('SSH keys')" :subtitle="t('Clone and push over SSH with one of these, no password asked. Commits you sign with one show as verified.')">
          <div class="flex flex-col gap-3 px-4 pb-4">
            <v-list v-if="keys?.length" density="compact" class="py-0 [&_.v-list-item-subtitle]:line-clamp-none">
              <v-list-item
                v-for="k in keys" :key="k.id" :prepend-icon="mdiKeyChainVariant" :title="k.name" lines="three"
                :subtitle="[k.type, t('added {when}', { when: dates.ago(k.createdAt) }), k.lastUsedAt ? t('last used {when}', { when: dates.ago(k.lastUsedAt) }) : t('never used'), k.fingerprint].join(' · ')"
              >
                <template #append>
                  <v-btn :icon="mdiDeleteOutline" variant="text" size="small" :aria-label="t('Delete {name}', { name: k.name })" @click="deleteKey(k.id, k.name)" />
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
        <gpg-keys />
      </template>

      <v-card v-if="section === 'tokens'" variant="outlined" class="border-outline-variant" :title="t('Access tokens')" :subtitle="t('Use one as the password for git over HTTP, for API clients or for AI assistants (MCP).')">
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
              :subtitle="tokenLine(token)" class="[&_.v-list-item-subtitle]:line-clamp-none"
            >
              <template #append>
                <v-btn :icon="mdiDeleteOutline" variant="text" size="small" :aria-label="t('Delete {name}', { name: token.name })" @click="deleteToken(token.id, token.name)" />
              </template>
            </v-list-item>
          </v-list>
          <v-form class="flex flex-wrap items-center gap-2" @submit.prevent="createToken">
            <v-text-field v-model="tokenForm.name" :label="t('Token name, e.g. laptop')" hide-details density="compact" class="min-w-48 flex-1" />
            <v-select v-model="tokenForm.scope" :items="SCOPES" :item-props="(s: typeof SCOPES[number]) => ({ title: s.title, subtitle: s.subtitle })" :label="t('What it may do')" hide-details density="compact" class="min-w-40 flex-1 sm:flex-none sm:w-44" />
            <v-select v-model="tokenForm.days" :items="tokenLives()" :label="t('Works for')" hide-details density="compact" class="min-w-32 flex-1 sm:flex-none sm:w-36" />
            <v-btn type="submit" color="primary" :disabled="!tokenForm.name" :text="t('Create token')" />
          </v-form>
        </div>
      </v-card>
    </section-pages>
  </div>
</template>
