<script setup lang="ts">
import { mdiAccountOffOutline, mdiAccountOutline, mdiContentCopy, mdiDeleteOutline, mdiDotsVertical, mdiEmailFastOutline, mdiLockReset, mdiShieldCheckOutline } from '@mdi/js'

const { t } = useI18n({ useScope: 'local' })
const { t: tg } = useI18n({ useScope: 'global' })

// The site's people: admin or not, invites by email, a link to set a new password, accounts turned off and on (when
// someone leaves: they can't sign in, their work and tracked time stay), and adding someone directly.
const me = useUser()
const dates = useDates()
const { data: users, refresh } = await useFetch('/api/admin/users')
const { data: invites, refresh: refreshInvites } = await useFetch('/api/admin/invites', { default: () => [] })
const error = ref('')
const form = reactive({ name: '', email: '', password: '' })

async function patch(id: number, body: { isAdmin?: boolean, disabled?: boolean }) {
  await $fetch(`/api/admin/users/${id}`, { method: 'PATCH', body }).catch(e => error.value = errorMessage(e))
  await refresh()
}
async function create() {
  error.value = ''
  try {
    await $fetch('/api/auth/register', { method: 'POST', body: form })
    Object.assign(form, { name: '', email: '', password: '' })
    await refresh()
  }
  catch (e) {
    error.value = errorMessage(e)
  }
}

// A link just made (invite or new password): shown once, as only its hash is kept; emailed too when there's SMTP.
const shown = ref<{ title: string, url: string, mailed: boolean, to: string }>()
const shownOpen = computed({ get: () => !!shown.value, set: open => !open && (shown.value = undefined) })
const { copy, copied } = useClipboard()
const invite = reactive({ email: '', isAdmin: false })
async function sendInvite() {
  error.value = ''
  try {
    const result = await $fetch<{ url: string, mailed: boolean }>('/api/admin/invites', { method: 'POST', body: invite })
    shown.value = { title: t('Invite link'), to: invite.email, ...result }
    Object.assign(invite, { email: '', isAdmin: false })
    await refreshInvites()
  }
  catch (e) {
    error.value = errorMessage(e)
  }
}
async function revoke(id: number) {
  await $fetch(`/api/admin/invites/${id}`, { method: 'DELETE' }).catch(toast.error)
  await refreshInvites()
}
async function resetLink(u: { id: number, name: string, email: string }) {
  const result = await $fetch<{ url: string, mailed: boolean }>(`/api/admin/users/${u.id}/reset`, { method: 'POST' }).catch(toast.error)
  if (result)
    shown.value = { title: t('New password for {name}', { name: u.name }), to: u.email, ...result }
}
</script>

<template>
  <div class="flex flex-col gap-4">
    <v-alert v-if="error" type="error" variant="tonal" density="compact" :text="error" closable @click:close="error = ''" />
    <div class="overflow-x-auto hairline rounded-lg">
      <v-table>
        <thead>
          <tr>
            <th>{{ t('User') }}</th><th>{{ tg('Email') }}</th><th>{{ t('Repos') }}</th><th>{{ t('2FA') }}</th><th>{{ t('Joined') }}</th><th>{{ tg('Admin') }}</th><th />
          </tr>
        </thead>
        <tbody>
          <tr v-for="u in users" :key="u.id" :class="{ 'text-medium-emphasis': u.disabled }">
            <td>
              <span class="flex items-center gap-2">
                <nuxt-link :to="`/${u.name}`" class="text-primary flex items-center gap-2">
                  <user-avatar :name="u.name" :size="24" :tooltip="false" />{{ u.name }}
                </nuxt-link>
                <v-chip v-if="u.disabled" size="x-small" variant="tonal" color="error" :text="t('Off')" />
              </span>
            </td>
            <td>{{ u.email }}</td>
            <td>{{ u.repos }}</td>
            <td><v-icon v-if="u.twoFactor" :icon="mdiShieldCheckOutline" color="success" size="18" :aria-label="t('On')" /></td>
            <td class="whitespace-nowrap">
              {{ timeAgo(u.createdAt) }}
            </td>
            <td>
              <v-switch :model-value="u.isAdmin" :disabled="u.id === me?.id" hide-details density="compact" @update:model-value="(v: boolean | null) => patch(u.id, { isAdmin: !!v })" />
            </td>
            <td>
              <v-menu v-if="u.id !== me?.id">
                <template #activator="{ props: menu }">
                  <v-btn v-bind="menu" :icon="mdiDotsVertical" size="small" variant="text" :aria-label="t('{name}: more', { name: u.name })" />
                </template>
                <v-list density="compact">
                  <v-list-item v-if="!u.disabled" :prepend-icon="mdiLockReset" :title="t('Link to set a new password')" @click="resetLink(u)" />
                  <v-list-item
                    v-if="u.disabled" :prepend-icon="mdiAccountOutline" :title="t('Turn the account back on')"
                    @click="patch(u.id, { disabled: false })"
                  />
                  <v-list-item
                    v-else :prepend-icon="mdiAccountOffOutline" :title="t('Turn the account off')" :subtitle="t('Signed out everywhere; their work stays')"
                    base-color="error" @click="patch(u.id, { disabled: true })"
                  />
                </v-list>
              </v-menu>
            </td>
          </tr>
        </tbody>
      </v-table>
    </div>

    <div class="grid gap-4 md:grid-cols-2">
      <v-card variant="outlined" class="border-outline-variant" :title="t('Invite by email')" :subtitle="t('A link to make their account, with this address. It works for 7 days, also while sign-up is closed.')">
        <v-form class="flex flex-col gap-2 px-4 pb-4" @submit.prevent="sendInvite">
          <v-text-field v-model="invite.email" :label="tg('Email')" type="email" hide-details density="compact" />
          <div class="flex flex-wrap items-center gap-2">
            <v-checkbox v-model="invite.isAdmin" :label="t('As an admin')" hide-details density="compact" />
            <v-spacer />
            <v-btn type="submit" color="primary" :prepend-icon="mdiEmailFastOutline" :disabled="!invite.email.includes('@')" :text="t('Invite')" />
          </div>
        </v-form>
        <template v-if="invites.length">
          <v-divider />
          <v-list density="compact" class="py-0">
            <v-list-subheader>{{ t('Not taken up yet') }}</v-list-subheader>
            <v-list-item
              v-for="i in invites" :key="i.id" :title="i.email"
              :subtitle="[i.isAdmin && tg('Admin'), t('by {name}', { name: i.invitedBy ?? t('someone') }), t('works until {date}', { date: dates.date(i.expiresAt) })].filter(Boolean).join(' · ')"
            >
              <template #append>
                <v-btn :icon="mdiDeleteOutline" size="small" variant="text" :aria-label="t('Take back the invite for {email}', { email: i.email })" @click="revoke(i.id)" />
              </template>
            </v-list-item>
          </v-list>
        </template>
      </v-card>

      <v-card variant="outlined" class="border-outline-variant" :title="t('Add a user')" :subtitle="t('With a password you give them. Works while sign-up is closed, too.')">
        <v-form class="flex flex-col gap-2 px-4 pb-4" @submit.prevent="create">
          <div class="grid gap-2 sm:grid-cols-2">
            <v-text-field v-model="form.name" :label="tg('Username')" hide-details density="compact" />
            <v-text-field v-model="form.email" :label="tg('Email')" type="email" hide-details density="compact" />
          </div>
          <div class="flex gap-2">
            <v-password-input v-model="form.password" :label="tg('Password')" autocomplete="new-password" hide-details density="compact" />
            <v-btn type="submit" color="primary" :text="t('Add user')" />
          </div>
        </v-form>
      </v-card>
    </div>

    <v-dialog v-model="shownOpen" max-width="560">
      <v-card v-if="shown" :title="shown.title">
        <div class="flex flex-col gap-3 px-4 pb-2">
          <i18n-t v-if="shown.mailed" scope="global" keypath="Sent to {email}. You can also give them the link yourself:" tag="p" class="text-body-medium">
            <template #email>
              <b>{{ shown.to }}</b>
            </template>
          </i18n-t>
          <i18n-t v-else scope="global" keypath="This server sends no email (NUXT_SMTP_URL): give {email} the link yourself. It's shown only now." tag="p" class="text-body-medium">
            <template #email>
              <b>{{ shown.to }}</b>
            </template>
          </i18n-t>
          <v-text-field :model-value="shown.url" readonly hide-details density="compact" class="font-code" @focus="($event.target as HTMLInputElement).select()">
            <template #append-inner>
              <v-btn :icon="mdiContentCopy" size="small" variant="text" :aria-label="copied ? t('Copied') : t('Copy the link')" @click="copy(shown.url)" />
            </template>
          </v-text-field>
        </div>
        <v-card-actions>
          <v-btn :text="tg('Done')" @click="shown = undefined" />
        </v-card-actions>
      </v-card>
    </v-dialog>
  </div>
</template>

<i18n lang="json">
{
  "en": {
    "2FA": "2FA",
    "A link to make their account, with this address. It works for 7 days, also while sign-up is closed.": "A link to make their account, with this address. It works for 7 days, also while sign-up is closed.",
    "Add a user": "Add a user",
    "Add user": "Add user",
    "As an admin": "As an admin",
    "Copied": "Copied",
    "Copy the link": "Copy the link",
    "Invite": "Invite",
    "Invite by email": "Invite by email",
    "Invite link": "Invite link",
    "Joined": "Joined",
    "Link to set a new password": "Link to set a new password",
    "New password for {name}": "New password for {name}",
    "Not taken up yet": "Not taken up yet",
    "Off": "Off",
    "On": "On",
    "Repos": "Repos",
    "Signed out everywhere; their work stays": "Signed out everywhere; their work stays",
    "Take back the invite for {email}": "Take back the invite for {email}",
    "Turn the account back on": "Turn the account back on",
    "Turn the account off": "Turn the account off",
    "User": "User",
    "With a password you give them. Works while sign-up is closed, too.": "With a password you give them. Works while sign-up is closed, too.",
    "by {name}": "by {name}",
    "someone": "someone",
    "works until {date}": "works until {date}",
    "{name}: more": "{name}: more"
  },
  "sl": {
    "2FA": "2FA",
    "A link to make their account, with this address. It works for 7 days, also while sign-up is closed.": "Povezava za ustvarjanje računa s tem naslovom. Deluje 7 dni, tudi ko je registracija zaprta.",
    "Add a user": "Dodaj uporabnika",
    "Add user": "Dodaj uporabnika",
    "As an admin": "Kot skrbnik",
    "Copied": "Kopirano",
    "Copy the link": "Kopiraj povezavo",
    "Invite": "Povabi",
    "Invite by email": "Povabi po e-pošti",
    "Invite link": "Povezava povabila",
    "Joined": "Pridružen",
    "Link to set a new password": "Povezava za nastavitev novega gesla",
    "New password for {name}": "Novo geslo za {name}",
    "Not taken up yet": "Še ni prevzeto",
    "Off": "Izklopljeno",
    "On": "Vklopljeno",
    "Repos": "Repozitoriji",
    "Signed out everywhere; their work stays": "Odjavljen povsod; njegovo delo ostane",
    "Take back the invite for {email}": "Prekliči povabilo za {email}",
    "Turn the account back on": "Znova omogoči račun",
    "Turn the account off": "Onemogoči račun",
    "User": "Uporabnik",
    "With a password you give them. Works while sign-up is closed, too.": "Z geslom, ki ga podate. Deluje tudi, ko je registracija zaprta.",
    "by {name}": "povabil/-a {name}",
    "someone": "nekdo",
    "works until {date}": "velja do {date}",
    "{name}: more": "{name}: več"
  }
}
</i18n>
