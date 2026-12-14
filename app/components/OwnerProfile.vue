<script setup lang="ts">
import { mdiAccountGroupOutline, mdiAccountMultipleOutline, mdiAccountOutline, mdiClose, mdiCodeBraces, mdiCogOutline, mdiFolderOutline, mdiLockOutline, mdiPinOutline, mdiPlus, mdiPulse, mdiSourceRepository, mdiStarOutline, mdiViewColumnOutline } from '@mdi/js'

// A user's or organization's page: their repos; an organization's subgroups and members, which its owners manage
// here. A subgroup (acme/platform) is an organization too: /acme/platform shows it (app/pages/[owner]/[repo].vue).
const props = defineProps<{ name: string }>()
const { t } = useI18n({ useScope: 'local' })
const { t: tg } = useI18n({ useScope: 'global' })

const route = useRoute()
const api = computed(() => `/api/owners/${encodeURIComponent(props.name)}`)
const { data: owner, error, refresh } = await useFetch(() => `/api/owners/${encodeURIComponent(props.name)}`)
if (error.value)
  throw createError({ statusCode: error.value.statusCode, message: errorMessage(error.value), fatal: true })
const { data: repos } = await useFetch('/api/repos', { query: { owner: props.name } })
const own = computed(() => props.name.split('/').at(-1)!)
useHead({ title: () => owner.value?.fullName || props.name })

// The tab is in the URL (?tab=board), so it can be linked to.
const tab = computed({
  get: () => String(route.query.tab ?? 'repos'),
  set: t => navigateTo({ path: route.path, query: { ...route.query, tab: t === 'repos' ? undefined : t } }, { replace: true }),
})
const member = reactive({ name: '', role: 'member' as 'member' | 'owner' })
const memberError = ref('')
const search = ref('')
// Only for those who add members: the user search is for signed-in people.
const { data: found } = useFetch('/api/users', { query: { q: refDebounced(search, 250) }, server: false, immediate: !!owner.value?.canManage })

async function addMember() {
  memberError.value = ''
  try {
    await $fetch(`${api.value}/members`, { method: 'POST', body: member })
    member.name = ''
    await refresh()
  }
  catch (e) {
    memberError.value = errorMessage(e)
  }
}
async function setRole(user: string, role: 'owner' | 'member') {
  await $fetch(`${api.value}/members`, { method: 'POST', body: { name: user, role } }).catch(e => memberError.value = errorMessage(e))
  await refresh()
}
const { data: ownerSnippets } = useFetch('/api/snippets', { query: { owner: props.name }, immediate: route.query.tab === 'snippets', watch: [() => route.query.tab], default: () => [] })
// Pins: up to six repos on top, chosen from theirs (an organization's, its subgroups' too) or any they can see.
const pinning = ref(false)
const pinned = ref<string[]>([])
const { data: pinnable, execute: loadPinnable } = useFetch('/api/repos', {
  query: owner.value?.kind === 'org' ? { owner: props.name, subgroups: 1 } : {},
  immediate: false,
  default: () => [],
})
function choosePins() {
  pinned.value = owner.value!.pins.map(r => `${r.owner}/${r.name}`)
  pinning.value = true
  loadPinnable()
}
async function savePins() {
  try {
    await $fetch(`${api.value}/pins`, { method: 'PUT', body: { repos: pinned.value } })
    pinning.value = false
    await refresh()
  }
  catch (e) {
    toast.error(e)
  }
}
async function removeMember(user: string) {
  await $fetch(`${api.value}/members/${user}`, { method: 'DELETE' }).catch(e => memberError.value = errorMessage(e))
  await refresh()
}
</script>

<template>
  <div v-if="owner" class="page-container py-6 flex flex-col gap-4">
    <div class="flex flex-wrap items-center gap-4">
      <user-avatar v-if="owner.kind === 'user'" :name="owner.name" :size="64" :tooltip="false" />
      <v-avatar v-else color="tertiary" size="64" class="text-headline-small" rounded="lg">
        {{ own[0]!.toUpperCase() }}
      </v-avatar>
      <div class="flex-1 min-w-48">
        <h1 class="text-headline-small">
          {{ owner.fullName || own }}
        </h1>
        <p class="text-body-medium text-medium-emphasis flex flex-wrap items-center gap-1">
          <v-icon :icon="owner.kind === 'org' ? mdiAccountGroupOutline : mdiAccountOutline" size="16" />

          <i18n-t v-if="owner.parents.length" tag="span" scope="global" keypath="Subgroup of {path}">
            <template #path>
              <template v-for="(p, i) in owner.parents" :key="p.name">
                <span v-if="i">/</span>
                <nuxt-link :to="`/${p.name}`" class="text-primary no-underline hover:underline">{{ p.name.split('/').at(-1) }}</nuxt-link>
              </template>
            </template>
          </i18n-t>
          <template v-else>
            {{ owner.kind === 'org' ? t('Organization') : owner.name }}
          </template>
          <template v-if="owner.description">
            · {{ owner.description }}
          </template>
        </p>
      </div>
      <v-btn v-if="owner.canManage" :to="{ path: '/orgs/new', query: { parent: owner.name } }" :prepend-icon="mdiFolderOutline" variant="outlined" :text="t('New subgroup')" />
      <v-btn v-if="owner.canCreate" :to="{ path: '/new', query: { owner: owner.name } }" :prepend-icon="mdiPlus" color="primary" :text="tg('New repository')" />
    </div>

    <v-tabs v-model="tab" density="compact" color="primary" class="hairline-b">
      <v-tab value="repos" :prepend-icon="mdiSourceRepository" :text="`${tg('Repositories')} ${repos?.length ?? ''}`" />
      <v-tab v-if="owner.kind === 'org'" value="board" :prepend-icon="mdiViewColumnOutline" :text="tg('Board')" />
      <v-tab v-if="owner.kind === 'org'" value="members" :prepend-icon="mdiAccountGroupOutline" :text="`${t('Members')} ${owner.members.length + owner.inherited.length}`" />
      <v-tab v-if="owner.kind === 'org' && owner.canCreate" value="teams" :prepend-icon="mdiAccountMultipleOutline" :text="t('Teams')" />
      <v-tab v-else value="activity" :prepend-icon="mdiPulse" :text="t('Activity')" />
      <v-tab v-if="owner.snippets" value="snippets" :prepend-icon="mdiCodeBraces" :text="`${tg('Snippets')} ${owner.snippets}`" />
      <v-tab v-if="owner.canManage" value="settings" :prepend-icon="mdiCogOutline" :text="tg('Settings')" />
    </v-tabs>

    <template v-if="tab === 'repos'">
      <div v-if="owner.pins.length" class="grid sm:grid-cols-2 gap-3">
        <v-card
          v-for="r in owner.pins" :key="`${r.owner}/${r.name}`" :to="repoPath(r.owner, r.name)" variant="outlined" class="border-outline-variant"
        >
          <v-card-item>
            <v-card-title class="text-title-small flex items-center gap-2">
              <v-icon :icon="mdiSourceRepository" size="18" class="text-medium-emphasis" />
              <span class="truncate">{{ r.owner === owner.name ? r.name : `${r.owner}/${r.name}` }}</span>
              <v-icon v-if="r.private" :icon="mdiLockOutline" size="14" class="text-medium-emphasis" :aria-label="tg('Private')" />
            </v-card-title>
            <v-card-subtitle v-if="r.description" class="whitespace-normal line-clamp-2">
              {{ r.description }}
            </v-card-subtitle>
          </v-card-item>
          <v-card-text v-if="r.stars" class="pt-0 flex items-center gap-1 text-body-small text-medium-emphasis">
            <v-icon :icon="mdiStarOutline" size="14" />{{ r.stars }}
          </v-card-text>
        </v-card>
      </div>
      <!-- Only where there's something to pin. -->
      <div v-if="owner.canPin && (owner.pins.length || repos?.length || owner.subgroups.length)" class="flex justify-end -my-2">
        <v-btn :prepend-icon="mdiPinOutline" variant="text" size="small" :text="owner.pins.length ? t('Change pins') : t('Pin repositories')" @click="choosePins" />
      </div>
      <v-dialog v-model="pinning" max-width="560">
        <v-card :title="t('Pinned repositories')" :subtitle="t('Up to six, on top of this page, in this order.')">
          <v-card-text>
            <v-autocomplete
              v-model="pinned" :items="pinnable.map(r => `${r.owner}/${r.name}`)" :label="tg('Repositories')" multiple chips closable-chips
              :counter="6" :rules="[(v: string[]) => v.length <= 6 || t('Six at most')]" hide-details="auto"
            />
          </v-card-text>
          <v-card-actions>
            <v-spacer />
            <v-btn :text="tg('Cancel')" @click="pinning = false" />
            <v-btn color="primary" variant="flat" :disabled="pinned.length > 6" :text="tg('Save')" @click="savePins" />
          </v-card-actions>
        </v-card>
      </v-dialog>
      <v-card v-if="owner.subgroups.length" variant="outlined" class="border-outline-variant">
        <v-list class="py-0">
          <v-list-item
            v-for="g in owner.subgroups" :key="g.name" :to="`/${g.name}`" :prepend-icon="mdiFolderOutline" class="hairline-b py-2"
            :title="g.fullName || g.name.split('/').at(-1)" :subtitle="g.description || undefined"
          >
            <template #append>
              <span class="text-body-small text-medium-emphasis whitespace-nowrap">
                {{ t('{count} repository | {count} repositories', g.repos) }}<template v-if="g.subgroups"> · {{ t('{count} subgroup | {count} subgroups', g.subgroups) }}</template>
              </span>
            </template>
          </v-list-item>
        </v-list>
      </v-card>
      <repo-list v-if="repos?.length" :repos="repos" hide-owner />
      <v-empty-state v-else-if="!owner.subgroups.length" :icon="mdiSourceRepository" :headline="t('No repositories here yet')" />
    </template>

    <activity-feed v-else-if="tab === 'activity'" :user="owner.name" />

    <v-card v-else-if="tab === 'snippets'" variant="outlined" class="border-outline-variant">
      <v-list class="py-0">
        <v-list-item
          v-for="s in ownerSnippets" :key="s.id" :to="`/snippets/${s.id}`" :prepend-icon="mdiCodeBraces" class="hairline-b py-2"
          :title="s.title" :subtitle="`${s.private ? 'Private · ' : ''}${s.files.join(', ')}`"
        />
      </v-list>
    </v-card>

    <org-board v-else-if="tab === 'board' && owner.kind === 'org'" :org="owner.name" />

    <org-teams
      v-else-if="tab === 'teams' && owner.kind === 'org'" :org="owner.name" :members="[...owner.members, ...owner.inherited].map(m => m.name)"
      :can-manage="owner.canManage"
    />

    <org-settings
      v-else-if="tab === 'settings' && owner.canManage" :org="owner.name" :inside="owner.parents.at(-1)?.name ?? null"
      :empty="!repos?.length && !owner.subgroups.length"
    />

    <template v-else>
      <v-alert v-if="memberError" type="error" variant="tonal" density="compact" :text="memberError" />
      <v-card variant="outlined" class="border-outline-variant">
        <v-list class="py-0">
          <!-- No :to on the row: it holds a select and a button (no controls inside a link). -->
          <v-list-item v-for="m in owner.members" :key="m.name" :subtitle="m.name" class="hairline-b">
            <template #prepend>
              <user-avatar :name="m.name" :size="32" class="mr-3" />
            </template>
            <v-list-item-title>
              <nuxt-link :to="`/${m.name}`" class="text-on-surface no-underline hover:underline">
                {{ m.fullName || m.name }}
              </nuxt-link>
            </v-list-item-title>
            <template #append>
              <v-select
                v-if="owner.canManage" :model-value="m.role" :items="['owner', 'member']" density="compact" hide-details class="w-36"
                @update:model-value="(role: 'owner' | 'member') => setRole(m.name, role)"
              />
              <v-chip v-else size="small" :text="m.role" />
              <v-btn v-if="owner.canManage" :icon="mdiClose" variant="text" size="small" :aria-label="tg('Remove {name}', { name: m.name })" @click="removeMember(m.name)" />
            </template>
          </v-list-item>
          <!-- From the organizations it's in: managed there. -->
          <v-list-item v-for="m in owner.inherited" :key="m.name" :subtitle="m.name" class="hairline-b">
            <template #prepend>
              <user-avatar :name="m.name" :size="32" class="mr-3" />
            </template>
            <v-list-item-title>
              <nuxt-link :to="`/${m.name}`" class="text-on-surface no-underline hover:underline">
                {{ m.fullName || m.name }}
              </nuxt-link>
            </v-list-item-title>
            <template #append>
              <nuxt-link :to="{ path: `/${m.from}`, query: { tab: 'members' } }" class="text-body-small text-medium-emphasis mr-2 no-underline hover:underline">
                {{ t('via {from}', { from: m.from }) }}
              </nuxt-link>
              <v-chip size="small" :text="m.role" />
            </template>
          </v-list-item>
        </v-list>
      </v-card>
      <v-form v-if="owner.canManage" class="flex flex-wrap gap-2 items-start" @submit.prevent="addMember">
        <v-autocomplete
          v-model="member.name" v-model:search="search" :items="(found ?? []).map(u => u.name)" :label="t('Add a member')" class="min-w-64"
          hide-no-data hide-details
        />
        <v-select v-model="member.role" :items="['member', 'owner']" :label="tg('Role')" class="w-36" hide-details />
        <v-btn type="submit" color="primary" size="large" :disabled="!member.name" :text="tg('Add')" />
      </v-form>
    </template>
  </div>
</template>

<i18n lang="json">
{
  "en": {
    "Activity": "Activity",
    "Add a member": "Add a member",
    "Change pins": "Change pins",
    "Members": "Members",
    "New subgroup": "New subgroup",
    "No repositories here yet": "No repositories here yet",
    "Organization": "Organization",
    "Pin repositories": "Pin repositories",
    "Pinned repositories": "Pinned repositories",
    "Six at most": "Six at most",
    "Teams": "Teams",
    "Up to six, on top of this page, in this order.": "Up to six, on top of this page, in this order.",
    "via {from}": "via {from}",
    "{count} repository | {count} repositories": "{count} repository | {count} repositories",
    "{count} subgroup | {count} subgroups": "{count} subgroup | {count} subgroups"
  },
  "sl": {
    "Activity": "Dejavnost",
    "Add a member": "Dodaj člana",
    "Change pins": "Spremeni pripete",
    "Members": "Člani",
    "New subgroup": "Nova podskupina",
    "No repositories here yet": "Tukaj še ni repozitorijev",
    "Organization": "Organizacija",
    "Pin repositories": "Pripni repozitorije",
    "Pinned repositories": "Pripeti repozitoriji",
    "Six at most": "Največ šest",
    "Teams": "Ekipe",
    "Up to six, on top of this page, in this order.": "Do šest, na vrhu te strani, v tem vrstnem redu.",
    "via {from}": "prek {from}",
    "{count} repository | {count} repositories": "{count} repozitorij | {count} repozitorija | {count} repozitoriji | {count} repozitorijev",
    "{count} subgroup | {count} subgroups": "{count} podskupina | {count} podskupini | {count} podskupine | {count} podskupin"
  }
}
</i18n>
