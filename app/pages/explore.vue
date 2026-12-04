<script setup lang="ts">
import type { RepoSummary } from '#shared/types/git'
import { mdiAccountGroupOutline, mdiAccountOutline, mdiMagnify, mdiPlus, mdiSourceRepository } from '@mdi/js'

// Everything the visitor can see: repositories, organizations, people. Tabs and search live in the URL.
useHead({ title: 'Explore' })
const user = useUser()
const route = useRoute()
const router = useRouter()
const tab = computed({ get: () => String(route.query.tab ?? 'repos'), set: t => router.replace({ query: { ...route.query, tab: t } }) })
const search = ref(String(route.query.q ?? ''))
// The field's ✕ makes it null.
const q = refDebounced(computed(() => search.value ?? ''), 250)
watch(q, value => router.replace({ query: { ...route.query, q: value || undefined } }))

const { data: repos } = await useFetch<RepoSummary[]>('/api/repos', { default: () => [] })
const sort = ref<'updated' | 'stars'>('updated')
const shownRepos = computed(() => repos.value
  .filter(r => `${r.owner}/${r.name} ${r.description} ${r.topics.join(' ')}`.toLowerCase().includes(q.value.toLowerCase()))
  .sort((a, b) => sort.value === 'stars' ? b.stars - a.stars : 0))
const { data: orgs } = await useFetch('/api/owners', { query: { kind: 'org', q }, default: () => [] })
const { data: people } = await useFetch('/api/owners', { query: { kind: 'user', q }, default: () => [] })
</script>

<template>
  <div class="page-container py-6 flex flex-col gap-4">
    <div class="flex flex-wrap items-center gap-3">
      <h1 class="text-headline-small">
        Explore
      </h1>
      <v-spacer />
      <v-text-field v-model="search" :prepend-inner-icon="mdiMagnify" placeholder="Search" density="compact" hide-details clearable class="max-w-80 min-w-56" />
    </div>
    <div class="flex flex-wrap items-center gap-2">
      <v-tabs v-model="tab" color="primary" density="compact" class="hairline-b">
        <v-tab value="repos" :prepend-icon="mdiSourceRepository" :text="`Repositories ${shownRepos.length}`" />
        <v-tab value="orgs" :prepend-icon="mdiAccountGroupOutline" :text="`Organizations ${orgs.length}`" />
        <v-tab value="people" :prepend-icon="mdiAccountOutline" :text="`People ${people.length}`" />
      </v-tabs>
      <v-spacer />
      <v-btn-toggle v-if="tab === 'repos'" v-model="sort" mandatory density="compact" variant="outlined" divided color="primary">
        <v-btn value="updated" text="Recently updated" />
        <v-btn value="stars" text="Most stars" />
      </v-btn-toggle>
      <v-btn v-if="user && tab === 'orgs'" to="/orgs/new" :prepend-icon="mdiPlus" color="primary" variant="tonal" text="New organization" />
    </div>

    <template v-if="tab === 'repos'">
      <repo-list v-if="shownRepos.length" :repos="shownRepos" />
      <v-empty-state v-else :icon="mdiSourceRepository" :headline="q ? `No repositories match “${q}”` : 'No repositories yet'" />
    </template>

    <div v-else class="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
      <v-card
        v-for="o in tab === 'orgs' ? orgs : people" :key="o.name" :to="`/${o.name}`" variant="outlined" class="border-outline-variant"
      >
        <div class="flex items-start gap-3 p-4">
          <user-avatar v-if="tab === 'people'" :name="o.name" :size="44" :tooltip="false" />
          <v-avatar v-else color="tertiary" rounded="lg" size="44" class="text-title-medium">
            {{ o.name[0]!.toUpperCase() }}
          </v-avatar>
          <div class="min-w-0 flex-1">
            <div class="flex items-center gap-2">
              <span class="text-title-medium truncate">{{ o.fullName || o.name }}</span>
              <v-chip v-if="o.mine" size="x-small" color="primary" variant="tonal" text="Member" />
            </div>
            <div class="text-body-small text-medium-emphasis">
              @{{ o.name }}
            </div>
            <p v-if="o.description" class="text-body-medium mt-1 line-clamp-2">
              {{ o.description }}
            </p>
            <div class="flex gap-3 mt-2 text-body-small text-medium-emphasis">
              <span>{{ o.repos }} {{ o.repos === 1 ? 'repository' : 'repositories' }}</span>
              <span v-if="tab === 'orgs'">{{ o.members }} {{ o.members === 1 ? 'member' : 'members' }}</span>
            </div>
          </div>
        </div>
      </v-card>
      <v-empty-state
        v-if="!(tab === 'orgs' ? orgs : people).length" class="sm:col-span-2 lg:col-span-3"
        :headline="q ? `No ${tab === 'orgs' ? 'organizations' : 'people'} match “${q}”` : tab === 'orgs' ? 'No organizations yet' : 'No one has signed up yet'"
      />
    </div>
  </div>
</template>
