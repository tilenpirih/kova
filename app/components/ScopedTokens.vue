<script setup lang="ts">
import type { Access } from '#shared/types/git'
import { mdiCheckboxMarkedCircleOutline, mdiContentCopy, mdiDeleteOutline, mdiKeyChainVariant, mdiKeyOutline, mdiRobotOutline } from '@mdi/js'

// Access tokens and deploy keys of a repo or an organization (server/utils/bots.ts): each a bot with a role there, for
// scripts, a CI elsewhere, a deploy. Folded until opened, as few need them. `api`: the repo's or organization's API path.
const props = defineProps<{ api: string, subtitle: string }>()
const ROLES = repoRoles()

interface Bot { id: number, login: string, name: string, role: Access, createdAt: string, lastUsedAt: string | null, expiresAt: string | null, createdBy: string | null, fingerprint: string | null }
const open = ref(false)
const { data: bots, refresh, execute } = useLiveFetch<Bot[]>(`${props.api}/tokens`, { immediate: false, default: () => [] })
watch(open, o => o && execute())
const dates = useDates()

const kind = ref<'token' | 'key'>('token')
const form = reactive({ name: '', role: 'read' as Access, publicKey: '', days: 365 })
const made = ref<{ login: string, token: string }>()
async function create() {
  try {
    const { login, token } = await $fetch<{ login: string, token?: string }>(`${props.api}/tokens`, { method: 'POST', body: { name: form.name, role: form.role, ...kind.value === 'key' ? { publicKey: form.publicKey } : { expiresAt: expiresIn(form.days) } } })
    made.value = token ? { login, token } : undefined
    if (!token)
      toast.success(t('Added: git over SSH works with that key'))
    Object.assign(form, { name: '', publicKey: '' })
    await refresh()
  }
  catch (e) {
    toast.error(e)
  }
}
async function revoke(bot: Bot) {
  if (!await confirmed({ title: t('Revoke {name}?', { name: bot.name }), text: t('Whatever uses it stops working.'), action: t('Revoke') }))
    return
  await $fetch(`${props.api}/tokens/${bot.id}`, { method: 'DELETE' }).then(() => toast.success(t('{name} revoked', { name: bot.name })), toast.error)
  await refresh()
}
const { copy, copied } = useClipboard({ copiedDuring: 1500 })
function botLine(b: Bot) {
  const made = b.createdBy ? t('made {when} by {name}', { when: dates.ago(b.createdAt), name: b.createdBy }) : t('made {when}', { when: dates.ago(b.createdAt) })
  return [b.login, b.fingerprint, tokenEnd(b.expiresAt, dates.date), made, b.lastUsedAt ? t('used {when}', { when: dates.ago(b.lastUsedAt) }) : t('never used')].filter(Boolean).join(' · ')
}
</script>

<template>
  <v-card variant="outlined" class="border-outline-variant">
    <v-card-item :prepend-icon="mdiKeyOutline" :title="t('Access tokens and deploy keys')" :subtitle="subtitle">
      <template #append>
        <v-btn variant="text" size="small" :text="open ? t('Hide') : t('Show')" @click="open = !open" />
      </template>
    </v-card-item>
    <div v-if="open" class="flex flex-col gap-3 px-4 pb-4">
      <v-alert v-if="made" type="success" variant="tonal" density="compact" closable @click:close="made = undefined">
        <div class="flex flex-col gap-1">
          <i18n-t tag="span" keypath="The token of {login}, shown this once: as {header}, or as the password with that name for git.">
            <template #login>
              <b>{{ made.login }}</b>
            </template>
            <template #header>
              <code>Authorization: Bearer …</code>
            </template>
          </i18n-t>
          <div class="flex items-center gap-1">
            <code class="font-code text-body-small break-all">{{ made.token }}</code>
            <v-btn :icon="copied ? mdiCheckboxMarkedCircleOutline : mdiContentCopy" variant="text" size="small" :aria-label="t('Copy token')" @click="copy(made.token)" />
          </div>
        </div>
      </v-alert>
      <v-list v-if="bots.length" density="compact" class="py-0">
        <v-list-item
          v-for="b in bots" :key="b.id" class="[&_.v-list-item-subtitle]:line-clamp-none [&_.v-list-item-subtitle]:break-words" :prepend-icon="b.fingerprint ? mdiKeyChainVariant : mdiRobotOutline" :title="`${b.name} · ${roleTitle(b.role)}`"
          :subtitle="botLine(b)"
        >
          <template #append>
            <v-btn :icon="mdiDeleteOutline" variant="text" size="small" :aria-label="t('Revoke {name}', { name: b.name })" @click="revoke(b)" />
          </template>
        </v-list-item>
      </v-list>
      <v-form class="flex flex-wrap gap-2" @submit.prevent="create">
        <v-btn-toggle v-model="kind" mandatory density="compact" variant="outlined" divided color="primary" class="w-full">
          <v-btn value="token" :prepend-icon="mdiKeyOutline" size="small" :text="t('Token')" :title="t('For the API and git over HTTP')" />
          <v-btn value="key" :prepend-icon="mdiKeyChainVariant" size="small" :text="t('SSH key')" :title="t('For git over SSH: a deploy key')" />
        </v-btn-toggle>
        <v-textarea
          v-if="kind === 'key'" v-model="form.publicKey" :label="t('Public key')" :placeholder="t('ssh-ed25519 AAAA… deploy{\'@\'}server')" rows="2" auto-grow density="compact" class="font-code w-full"
          :hint="t('Made where it\'s used: ssh-keygen -t ed25519. A key opens this one place only.')" persistent-hint
        />
        <v-text-field v-model="form.name" :label="t('What it\'s for')" :placeholder="t('deploy, nightly backup')" density="compact" hide-details class="min-w-48 flex-1" />
        <v-select v-model="form.role" :items="ROLES" :label="t('Role')" density="compact" hide-details class="w-40" />
        <v-select v-if="kind === 'token'" v-model="form.days" :items="tokenLives()" :label="t('Works for')" density="compact" hide-details class="w-36" />
        <v-btn type="submit" color="primary" :disabled="!form.name.trim() || (kind === 'key' && !form.publicKey.trim())" :text="kind === 'key' ? t('Add key') : t('Make token')" />
      </v-form>
    </div>
  </v-card>
</template>
