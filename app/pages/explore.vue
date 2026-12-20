<script setup lang="ts">
import type { RepoSummary } from '#shared/types/git'
import { mdiAccountGroupOutline, mdiAccountOutline, mdiMagnify, mdiPlus, mdiSourceRepository } from '@mdi/js'

// Everything the visitor can see: repositories, organizations, people. Tabs and search live in the URL.
useHead({ title: t('Explore') })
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
        {{ t('Explore') }}
      </h1>
      <div class="flex-grow-1" />
      <app-text-field v-model="search" :prepend-inner-icon="mdiMagnify" :placeholder="t('Search')" density="compact" hide-details clearable class="max-w-80 min-w-56" />
    </div>
    <div class="flex flex-wrap items-center gap-2">
      <app-tabs v-model="tab" color="primary" density="compact" class="hairline-b">
        <app-tab value="repos" :prepend-icon="mdiSourceRepository" :text="`${t('Repositories')} ${shownRepos.length}`" />
        <app-tab value="orgs" :prepend-icon="mdiAccountGroupOutline" :text="`${t('Organizations')} ${orgs.length}`" />
        <app-tab value="people" :prepend-icon="mdiAccountOutline" :text="`${t('People')} ${people.length}`" />
      </app-tabs>
      <div class="flex-grow-1" />
      <app-btn-toggle v-if="tab === 'repos'" v-model="sort" mandatory density="compact" variant="outlined" divided color="primary">
        <app-btn value="updated" :text="t('Recently updated')" />
        <app-btn value="stars" :text="t('Most stars')" />
      </app-btn-toggle>
      <app-btn v-if="user && tab === 'orgs'" to="/orgs/new" :prepend-icon="mdiPlus" color="primary" variant="tonal" :text="t('New organization')" />
    </div>

    <template v-if="tab === 'repos'">
      <repo-list v-if="shownRepos.length" :repos="shownRepos" />
      <app-empty-state v-else :icon="mdiSourceRepository" :headline="q ? t('No repositories match “{q}”', { q }) : t('No repositories yet')" />
    </template>

    <div v-else class="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
      <app-card
        v-for="o in tab === 'orgs' ? orgs : people" :key="o.name" :to="`/${o.name}`" variant="outlined" class="border-outline-variant"
      >
        <div class="flex items-start gap-3 p-4">
          <user-avatar v-if="tab === 'people'" :name="o.name" :size="44" :tooltip="false" />
          <app-avatar v-else color="tertiary" rounded="lg" size="44" class="text-title-medium">
            {{ o.name[0]!.toUpperCase() }}
          </app-avatar>
          <div class="min-w-0 flex-1">
            <div class="flex items-center gap-2">
              <span class="text-title-medium truncate">{{ o.fullName || o.name }}</span>
              <app-chip v-if="o.mine" size="x-small" color="primary" variant="tonal" :text="t('Member')" />
            </div>
            <div class="text-body-small text-medium-emphasis">
              @{{ o.name }}
            </div>
            <p v-if="o.description" class="text-body-medium mt-1 line-clamp-2">
              {{ o.description }}
            </p>
            <div class="flex gap-3 mt-2 text-body-small text-medium-emphasis">
              <span>{{ t('{count} repository | {count} repositories', o.repos) }}</span>
              <span v-if="tab === 'orgs'">{{ t('{count} member | {count} members', o.members) }}</span>
            </div>
          </div>
        </div>
      </app-card>
      <app-empty-state
        v-if="!(tab === 'orgs' ? orgs : people).length" class="sm:col-span-2 lg:col-span-3"
        :headline="q ? (tab === 'orgs' ? t('No organizations match “{q}”', { q }) : t('No people match “{q}”', { q })) : tab === 'orgs' ? t('No organizations yet') : t('No one has signed up yet')"
      />
    </div>
  </div>
</template>
