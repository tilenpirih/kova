<script setup lang="ts">
import type { Access } from '#shared/types/git'
import { mdiCheckboxMarkedCircleOutline, mdiContentCopy, mdiDeleteOutline, mdiKeyOutline, mdiRobotOutline } from '@mdi/js'

// Access tokens of a repo or an organization (server/utils/bots.ts): each a bot with a role there, for scripts, a CI
// elsewhere, a deploy. Folded until opened, as few need them. `api`: the repo's or organization's API path.
const props = defineProps<{ api: string, subtitle: string }>()
const { t } = useI18n({ useScope: 'local' })
const { t: tg } = useI18n({ useScope: 'global' })
const ROLES = repoRoles()

interface Bot { id: number, login: string, name: string, role: Access, createdAt: string, lastUsedAt: string | null, createdBy: string | null }
const open = ref(false)
const { data: bots, refresh, execute } = useFetch<Bot[]>(`${props.api}/tokens`, { immediate: false, default: () => [] })
watch(open, o => o && execute())
const dates = useDates()

const form = reactive({ name: '', role: 'read' as Access })
const made = ref<{ login: string, token: string }>()
async function create() {
  try {
    made.value = await $fetch<{ login: string, token: string }>(`${props.api}/tokens`, { method: 'POST', body: form })
    form.name = ''
    await refresh()
  }
  catch (e) {
    toast.error(e)
  }
}
async function revoke(bot: Bot) {
  await $fetch(`${props.api}/tokens/${bot.id}`, { method: 'DELETE' }).then(() => toast.success(t('{name} revoked', { name: bot.name })), toast.error)
  await refresh()
}
const { copy, copied } = useClipboard({ copiedDuring: 1500 })
function botLine(b: Bot) {
  const made = b.createdBy ? t('made {when} by {name}', { when: dates.ago(b.createdAt), name: b.createdBy }) : t('made {when}', { when: dates.ago(b.createdAt) })
  return [b.login, made, b.lastUsedAt ? t('used {when}', { when: dates.ago(b.lastUsedAt) }) : t('never used')].join(' · ')
}
</script>

<template>
  <v-card variant="outlined" class="border-outline-variant">
    <v-card-item :prepend-icon="mdiKeyOutline" :title="t('Access tokens')" :subtitle="subtitle">
      <template #append>
        <v-btn variant="text" size="small" :text="open ? t('Hide') : t('Show')" @click="open = !open" />
      </template>
    </v-card-item>
    <div v-if="open" class="flex flex-col gap-3 px-4 pb-4">
      <v-alert v-if="made" type="success" variant="tonal" density="compact" closable @click:close="made = undefined">
        <div class="flex flex-col gap-1">
          <i18n-t tag="span" scope="global" keypath="The token of {login}, shown this once: as {header}, or as the password with that name for git.">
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
          v-for="b in bots" :key="b.id" :prepend-icon="mdiRobotOutline" :title="`${b.name} · ${roleTitle(b.role)}`"
          :subtitle="botLine(b)"
        >
          <template #append>
            <v-btn :icon="mdiDeleteOutline" variant="text" size="small" :aria-label="t('Revoke {name}', { name: b.name })" @click="revoke(b)" />
          </template>
        </v-list-item>
      </v-list>
      <v-form class="flex flex-wrap gap-2" @submit.prevent="create">
        <v-text-field v-model="form.name" :label="t('What it\'s for')" :placeholder="t('deploy, nightly backup')" density="compact" hide-details class="min-w-48 flex-1" />
        <v-select v-model="form.role" :items="ROLES" :label="tg('Role')" density="compact" hide-details class="w-40" />
        <v-btn type="submit" color="primary" :disabled="!form.name.trim()" :text="t('Make token')" />
      </v-form>
    </div>
  </v-card>
</template>

<i18n lang="json">
{
  "en": {
    "Access tokens": "Access tokens",
    "Copy token": "Copy token",
    "Hide": "Hide",
    "Make token": "Make token",
    "Revoke {name}": "Revoke {name}",
    "Show": "Show",
    "What it's for": "What it's for",
    "deploy, nightly backup": "deploy, nightly backup",
    "made {when}": "made {when}",
    "made {when} by {name}": "made {when} by {name}",
    "never used": "never used",
    "used {when}": "used {when}",
    "{name} revoked": "{name} revoked"
  },
  "sl": {
    "Access tokens": "Žetoni za dostop",
    "Copy token": "Kopiraj žeton",
    "Hide": "Skrij",
    "Make token": "Ustvari žeton",
    "Revoke {name}": "Prekliči {name}",
    "Show": "Pokaži",
    "What it's for": "Čemu je namenjen",
    "deploy, nightly backup": "namestitev, nočna varnostna kopija",
    "made {when}": "ustvarjen {when}",
    "made {when} by {name}": "ustvaril/-a {name} {when}",
    "never used": "nikoli uporabljen",
    "used {when}": "uporabljen {when}",
    "{name} revoked": "{name} preklican"
  }
}
</i18n>
