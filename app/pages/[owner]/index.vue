<script setup lang="ts">
import { mdiAccountGroupOutline, mdiAccountMultipleOutline, mdiAccountOutline, mdiClose, mdiPlus, mdiPulse, mdiSourceRepository, mdiViewColumnOutline } from '@mdi/js'

// A user's or organization's page: their repos; an organization's members, which its owners manage here.
const route = useRoute()
const name = computed(() => String(route.params.owner))
const { data: owner, error, refresh } = await useFetch(() => `/api/owners/${name.value}`)
if (error.value)
  throw createError({ statusCode: error.value.statusCode, statusMessage: error.value.statusMessage, fatal: true })
const { data: repos } = await useFetch('/api/repos', { query: { owner: name } })
useHead({ title: () => owner.value?.fullName || name.value })

// The tab is in the URL (?tab=board), so it can be linked to.
const tab = computed({
  get: () => String(route.query.tab ?? 'repos'),
  set: t => navigateTo({ query: { ...route.query, tab: t === 'repos' ? undefined : t } }, { replace: true }),
})
const member = reactive({ name: '', role: 'member' as 'member' | 'owner' })
const memberError = ref('')
const search = ref('')
// Only for those who add members: the user search is for signed-in people.
const { data: found } = useFetch('/api/users', { query: { q: refDebounced(search, 250) }, server: false, immediate: !!owner.value?.canManage })

async function addMember() {
  memberError.value = ''
  try {
    await $fetch(`/api/owners/${name.value}/members`, { method: 'POST', body: member })
    member.name = ''
    await refresh()
  }
  catch (e) {
    memberError.value = errorMessage(e)
  }
}
async function setRole(user: string, role: 'owner' | 'member') {
  await $fetch(`/api/owners/${name.value}/members`, { method: 'POST', body: { name: user, role } }).catch(e => memberError.value = errorMessage(e))
  await refresh()
}
async function removeMember(user: string) {
  await $fetch(`/api/owners/${name.value}/members/${user}`, { method: 'DELETE' }).catch(e => memberError.value = errorMessage(e))
  await refresh()
}
</script>

<template>
  <div v-if="owner" class="page-container py-8 flex flex-col gap-4">
    <div class="flex flex-wrap items-center gap-4">
      <user-avatar v-if="owner.kind === 'user'" :name="owner.name" :size="64" :tooltip="false" />
      <v-avatar v-else color="tertiary" size="64" class="text-headline-small" rounded="lg">
        {{ owner.name[0]!.toUpperCase() }}
      </v-avatar>
      <div class="flex-1 min-w-48">
        <h1 class="text-headline-small">
          {{ owner.fullName || owner.name }}
        </h1>
        <p class="text-body-medium text-medium-emphasis flex items-center gap-1">
          <v-icon :icon="owner.kind === 'org' ? mdiAccountGroupOutline : mdiAccountOutline" size="16" />
          {{ owner.kind === 'org' ? 'Organization' : owner.name }}<template v-if="owner.description">
            · {{ owner.description }}
          </template>
        </p>
      </div>
      <v-btn v-if="owner.canCreate" :to="{ path: '/new', query: { owner: owner.name } }" :prepend-icon="mdiPlus" color="primary" text="New repository" />
    </div>

    <v-tabs v-model="tab" density="compact" color="primary" class="hairline-b">
      <v-tab value="repos" :prepend-icon="mdiSourceRepository" :text="`Repositories ${repos?.length ?? ''}`" />
      <v-tab v-if="owner.kind === 'org'" value="board" :prepend-icon="mdiViewColumnOutline" text="Board" />
      <v-tab v-if="owner.kind === 'org'" value="members" :prepend-icon="mdiAccountGroupOutline" :text="`Members ${owner.members.length}`" />
      <v-tab v-if="owner.kind === 'org' && owner.canCreate" value="teams" :prepend-icon="mdiAccountMultipleOutline" text="Teams" />
      <v-tab v-else value="activity" :prepend-icon="mdiPulse" text="Activity" />
    </v-tabs>

    <template v-if="tab === 'repos'">
      <repo-list v-if="repos?.length" :repos="repos" hide-owner />
      <v-empty-state v-else :icon="mdiSourceRepository" headline="No repositories here yet" />
    </template>

    <activity-feed v-else-if="tab === 'activity'" :user="owner.name" />

    <org-board v-else-if="tab === 'board' && owner.kind === 'org'" :org="owner.name" />

    <org-teams v-else-if="tab === 'teams' && owner.kind === 'org'" :org="owner.name" :members="owner.members.map(m => m.name)" :can-manage="owner.canManage" />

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
              <v-btn v-if="owner.canManage" :icon="mdiClose" variant="text" size="small" :aria-label="`Remove ${m.name}`" @click="removeMember(m.name)" />
            </template>
          </v-list-item>
        </v-list>
      </v-card>
      <v-form v-if="owner.canManage" class="flex flex-wrap gap-2 items-start" @submit.prevent="addMember">
        <v-autocomplete
          v-model="member.name" v-model:search="search" :items="(found ?? []).map(u => u.name)" label="Add a member" class="min-w-64"
          hide-no-data hide-details
        />
        <v-select v-model="member.role" :items="['member', 'owner']" label="Role" class="w-36" hide-details />
        <v-btn type="submit" color="primary" size="large" :disabled="!member.name" text="Add" />
      </v-form>
    </template>
  </div>
</template>
