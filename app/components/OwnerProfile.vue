<script setup lang="ts">
import { mdiAccountGroupOutline, mdiAccountMultipleOutline, mdiAccountOutline, mdiCodeBraces, mdiCogOutline, mdiFileSearchOutline, mdiFolderOutline, mdiLockOutline, mdiMagnify, mdiMenuDown, mdiPinOutline, mdiPlus, mdiPulse, mdiSourceRepository, mdiStarOutline, mdiViewColumnOutline } from '@mdi/js'

// A user's or organization's page: their repos; an organization's subgroups and members, which its owners manage
// here. A subgroup (acme/platform) is an organization too: /acme/platform shows it (app/pages/[owner]/[repo].vue).
const props = defineProps<{ name: string }>()

const route = useRoute()
const user = useUser()
const api = computed(() => `/api/owners/${encodeURIComponent(props.name)}`)
const { data: owner, error, refresh } = await useLiveFetch(() => `/api/owners/${encodeURIComponent(props.name)}`)
if (error.value)
  throw createError({ statusCode: error.value.statusCode, message: errorMessage(error.value), fatal: true })
// A page at a time, with a search once there's more than one (?q=, ?page=).
const search = useQuerySearch()
const { data: found } = await useFetch('/api/explore', { query: computed(() => ({ owner: props.name, q: route.query.q, page: route.query.page })) })
const own = computed(() => props.name.split('/').at(-1)!)
useHead({ title: () => owner.value?.fullName || props.name })
usePreview(() => owner.value && { title: owner.value.fullName || props.name, description: owner.value.description, of: props.name })

// The tab is in the URL (?tab=board), so it can be linked to.
const tab = computed({
  // A link to the teams (@acme/backend in a comment) leads those who don't see them to the repositories.
  get: () => route.query.tab === 'teams' && !owner.value?.canCreate ? 'repos' : String(route.query.tab ?? 'repos'),
  set: t => navigateTo({ path: route.path, query: { tab: t === 'repos' ? undefined : t } }, { replace: true }),
})
const member = reactive({ name: '', role: 'member' as 'member' | 'owner' })
const memberError = ref('')
const personSearch = ref('')
const ROLES = [{ value: 'member' as const, title: t('Member') }, { value: 'owner' as const, title: t('Owner') }]
const roleOf = (role: string) => ROLES.find(r => r.value === role)?.title ?? role
// Only for those who add members: the user search is for signed-in people.
const { data: people } = useFetch('/api/users', { query: { q: refDebounced(personSearch, 250) }, server: false, immediate: !!owner.value?.canManage })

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
function choosePins() {
  pinned.value = owner.value!.pins.map(r => `${r.owner}/${r.name}`)
  pinning.value = true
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
// An organization of thousands: a hundred at a time, and a search. Its own first, then those from the ones it's in.
const memberSearch = ref('')
const most = ref(100)
watch(memberSearch, () => most.value = 100)
const listed = computed(() => {
  const q = (memberSearch.value ?? '').trim().toLowerCase()
  const found = <T extends { name: string, fullName: string }>(list: T[]) => q ? list.filter(m => `${m.name} ${m.fullName}`.toLowerCase().includes(q)) : list
  const [own, inherited] = [found(owner.value!.members), found(owner.value!.inherited)]
  return { own: own.slice(0, most.value), inherited: inherited.slice(0, Math.max(0, most.value - own.length)), more: own.length + inherited.length > most.value }
})
// One menu for all of them, opened at the button pressed.
const changing = ref<{ name: string, role: 'owner' | 'member', at: Element }>()
const roleOpen = ref(false)
function openRole(e: Event, m: { name: string, role: 'owner' | 'member' }) {
  changing.value = { name: m.name, role: m.role, at: e.currentTarget as Element }
  roleOpen.value = true
}
async function removeMember(user: string) {
  if (!await confirmed({ title: t('Remove {name}?', { name: user }), text: t('They leave the organization and its teams, and lose their roles in its repositories.'), action: t('Remove') }))
    return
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
        <p class="text-body-medium text-medium-emphasis">
          <v-icon :icon="owner.kind === 'org' ? mdiAccountGroupOutline : mdiAccountOutline" size="16" class="mr-1 -mt-0.5" />

          <i18n-t v-if="owner.parents.length" tag="span" keypath="Subgroup of {path}">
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
      <v-btn v-if="owner.canCreate" :to="{ path: '/new', query: { owner: owner.name } }" :prepend-icon="mdiPlus" color="primary" :text="t('New repository')" />
    </div>

    <v-tabs v-model="tab" density="compact" color="primary" class="hairline-b">
      <v-tab value="repos" :prepend-icon="mdiSourceRepository" :text="`${t('Repositories')} ${route.query.q ? '' : found?.count ?? ''}`" />
      <v-tab v-if="owner.kind === 'org'" value="board" :prepend-icon="mdiViewColumnOutline" :text="t('Board')" />
      <v-tab v-if="owner.kind === 'org'" value="members" :prepend-icon="mdiAccountGroupOutline" :text="`${t('Members')} ${owner.members.length + owner.inherited.length}`" />
      <v-tab v-if="owner.kind === 'org' && owner.canCreate" value="teams" :prepend-icon="mdiAccountMultipleOutline" :text="t('Teams')" />
      <v-tab v-else value="activity" :prepend-icon="mdiPulse" :text="t('Activity')" />
      <v-tab v-if="owner.snippets" value="snippets" :prepend-icon="mdiCodeBraces" :text="`${t('Snippets')} ${owner.snippets}`" />
      <v-tab v-if="owner.canManage" value="settings" :prepend-icon="mdiCogOutline" :text="t('Settings')" />
    </v-tabs>

    <template v-if="tab === 'repos'">
      <activity-calendar v-if="owner.kind === 'user'" :user="owner.name" />
      <div v-if="owner.pins.length" class="grid sm:grid-cols-2 gap-3">
        <v-card
          v-for="r in owner.pins" :key="`${r.owner}/${r.name}`" :to="repoPath(r.owner, r.name)" variant="outlined" class="border-outline-variant"
        >
          <v-card-item>
            <v-card-title class="text-title-small flex items-center gap-2">
              <v-icon :icon="mdiSourceRepository" size="18" class="text-medium-emphasis" />
              <span class="truncate">{{ r.owner === owner.name ? r.name : `${r.owner}/${r.name}` }}</span>
              <v-icon v-if="r.private" :icon="mdiLockOutline" size="14" class="text-medium-emphasis" :aria-label="t('Private')" />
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
      <div v-if="user && (found?.count || owner.subgroups.length)" class="flex justify-end flex-wrap -my-2">
        <v-btn :to="{ path: '/explore', query: { tab: 'code', owner: owner.name } }" :prepend-icon="mdiFileSearchOutline" variant="text" size="small" :text="t('Search the code')" />
        <v-btn v-if="owner.canPin" :prepend-icon="mdiPinOutline" variant="text" size="small" :text="owner.pins.length ? t('Change pins') : t('Pin repositories')" @click="choosePins" />
      </div>
      <v-dialog v-model="pinning" max-width="560">
        <v-card :title="t('Pinned repositories')" :subtitle="t('Up to six, on top of this page, in this order.')">
          <v-card-text>
            <repo-picker
              v-model="pinned" :org="owner.kind === 'org' ? owner.name : undefined" :counter="6"
              :rules="[(v: string[]) => v.length <= 6 || t('Six at most')]" hide-details="auto"
            />
          </v-card-text>
          <v-card-actions>
            <v-spacer />
            <v-btn :text="t('Cancel')" @click="pinning = false" />
            <v-btn color="primary" variant="flat" :disabled="pinned.length > 6" :text="t('Save')" @click="savePins" />
          </v-card-actions>
        </v-card>
      </v-dialog>
      <v-card v-if="owner.subgroups.length" variant="outlined" class="border-outline-variant">
        <v-list class="py-0" role="group">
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
      <v-text-field
        v-if="route.query.q || (found && found.pages > 1)" v-model="search" :prepend-inner-icon="mdiMagnify" data-search :placeholder="t('Search repositories')" :aria-label="t('Search repositories')"
        density="compact" hide-details clearable class="flex-none sm:max-w-120"
      />
      <repo-list v-if="found?.repos.length" :repos="found.repos" hide-owner />
      <list-pages v-if="found" :pages="found.pages" />
      <v-empty-state v-if="route.query.q && found && !found.count" :icon="mdiMagnify" :headline="t('No repositories match “{q}”', { q: String(route.query.q) })" />
      <v-empty-state v-else-if="found && !found.count && !owner.subgroups.length" :icon="mdiSourceRepository" :headline="t('No repositories here yet')" />
    </template>

    <activity-feed v-else-if="tab === 'activity'" :user="owner.name" />

    <v-card v-else-if="tab === 'snippets'" variant="outlined" class="border-outline-variant">
      <v-list class="py-0" role="group">
        <v-list-item
          v-for="s in ownerSnippets" :key="s.id" :to="`/snippets/${s.id}`" :prepend-icon="mdiCodeBraces" class="hairline-b py-2"
          :title="s.title" :subtitle="[s.private && t('Private'), s.files.join(', ')].filter(Boolean).join(' · ')"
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
      :empty="!found?.count && !owner.subgroups.length"
    />

    <template v-else>
      <v-alert v-if="memberError" type="error" variant="tonal" density="compact" :text="memberError" />
      <v-text-field
        v-if="owner.members.length + owner.inherited.length > 20" v-model="memberSearch" :prepend-inner-icon="mdiMagnify" data-search :placeholder="t('Find a member')"
        :aria-label="t('Find a member')" density="compact" hide-details clearable class="flex-none w-full sm:w-80"
      />
      <v-card variant="outlined" class="border-outline-variant">
        <v-list class="py-0">
          <!-- No :to on the row: it holds a select and a button (no controls inside a link). -->
          <v-list-item v-for="m in listed.own" :key="m.name" :subtitle="m.name" class="hairline-b">
            <template #prepend>
              <user-avatar :name="m.name" :size="32" class="mr-3" />
            </template>
            <v-list-item-title>
              <nuxt-link :to="`/${m.name}`" class="text-on-surface no-underline hover:underline">
                {{ m.fullName || m.name }}
              </nuxt-link>
            </v-list-item-title>
            <template #append>
              <v-btn
                v-if="owner.canManage" :append-icon="mdiMenuDown" variant="outlined" size="small" class="border-outline-variant" aria-haspopup="menu" :text="roleOf(m.role)"
                :aria-label="t('Role of {name}: {role}', { name: m.name, role: roleOf(m.role) })" @click="openRole($event, m)"
              />
              <v-chip v-else size="small" :text="roleOf(m.role)" />
              <button v-if="owner.canManage" type="button" class="round-button" :aria-label="t('Remove {name}', { name: m.name })" :title="t('Remove {name}', { name: m.name })" @click="removeMember(m.name)">
                <span class="i-mdiClose size-5" />
              </button>
            </template>
          </v-list-item>
          <!-- From the organizations it's in: managed there. -->
          <v-list-item v-for="m in listed.inherited" :key="m.name" :subtitle="m.name" class="hairline-b">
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
              <v-chip size="small" :text="roleOf(m.role)" />
            </template>
          </v-list-item>
        </v-list>
        <p v-if="!listed.own.length && !listed.inherited.length" class="px-4 py-3 text-body-medium text-medium-emphasis">
          {{ t('Nothing matches') }}
        </p>
      </v-card>
      <v-menu v-model="roleOpen" :target="changing?.at" location="bottom end">
        <v-list v-if="changing" density="compact">
          <v-list-item v-for="r in ROLES" :key="r.value" :title="r.title" :active="r.value === changing.role" color="primary" @click="r.value === changing.role || setRole(changing.name, r.value)" />
        </v-list>
      </v-menu>
      <v-btn v-if="listed.more" variant="text" class="self-center" :text="t('Show more')" @click="most += 200" />
      <v-form v-if="owner.canManage" class="flex flex-wrap gap-2 items-start" @submit.prevent="addMember">
        <v-autocomplete
          v-model="member.name" v-model:search="personSearch" :items="(people ?? []).map(u => u.name)" :label="t('Add a member')" class="min-w-64"
          hide-no-data hide-details
        />
        <v-select v-model="member.role" :items="ROLES" :label="t('Role')" class="w-36" hide-details />
        <v-btn type="submit" color="primary" size="large" :disabled="!member.name" :text="t('Add')" />
      </v-form>
    </template>
  </div>
</template>
