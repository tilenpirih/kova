<script setup lang="ts">
import { mdiAccountGroupOutline, mdiAccountOutline, mdiCodeTags, mdiMagnify, mdiPlus, mdiSourceRepository } from '@mdi/js'

// Everything the visitor can see: repositories, organizations, people, and (signed in) the code in them. Tabs and search
// live in the URL.
useHead({ title: t('Explore') })
const user = useUser()
const route = useRoute()
const router = useRouter()
const TABS = ['repos', 'orgs', 'people', ...user.value ? ['code'] : []]
const tab = computed({
  get: () => TABS.find(name => name === route.query.tab) ?? 'repos',
  set: name => router.replace({ query: { ...route.query, page: undefined, owner: undefined, tab: name === 'repos' ? undefined : name } }),
})
const search = useQuerySearch(250)
const q = computed(() => String(route.query.q ?? ''))
const sort = computed({ get: () => route.query.sort === 'stars' ? 'stars' : 'updated', set: s => router.replace({ query: { ...route.query, page: undefined, sort: s === 'stars' ? s : undefined } }) })
const { data: found } = await useFetch('/api/explore', { query: computed(() => ({ q: q.value, sort: sort.value, page: route.query.page })) })
const { data: orgs } = await useFetch('/api/owners', { query: { kind: 'org', q }, default: () => [] })
const { data: people } = await useFetch('/api/owners', { query: { kind: 'user', q }, default: () => [] })
</script>

<template>
  <div class="page-container py-6 flex flex-col gap-4">
    <div class="flex flex-wrap items-center gap-3">
      <h1 class="text-headline-small">
        {{ t('Explore') }}
      </h1>
      <v-spacer />
      <v-text-field v-if="tab !== 'code'" v-model="search" :prepend-inner-icon="mdiMagnify" data-search :placeholder="t('Search')" density="compact" hide-details clearable class="max-w-80 min-w-56" />
    </div>
    <div class="flex flex-wrap items-center gap-2">
      <v-tabs v-model="tab" color="primary" density="compact" class="hairline-b">
        <v-tab value="repos" :prepend-icon="mdiSourceRepository" :text="`${t('Repositories')} ${found?.count ?? ''}`" />
        <v-tab value="orgs" :prepend-icon="mdiAccountGroupOutline" :text="`${t('Organizations')} ${orgs.length}`" />
        <v-tab value="people" :prepend-icon="mdiAccountOutline" :text="`${t('People')} ${people.length}`" />
        <v-tab v-if="user" value="code" :prepend-icon="mdiCodeTags" :text="t('Code')" />
      </v-tabs>
      <v-spacer />
      <v-btn-toggle v-if="tab === 'repos'" v-model="sort" mandatory density="compact" variant="outlined" divided color="primary">
        <v-btn value="updated" :text="t('Recently updated')" />
        <v-btn value="stars" :text="t('Most stars')" />
      </v-btn-toggle>
      <v-btn v-if="user && tab === 'orgs'" to="/orgs/new" :prepend-icon="mdiPlus" color="primary" variant="tonal" :text="t('New organization')" />
    </div>

    <template v-if="tab === 'repos'">
      <repo-list v-if="found?.repos.length" :repos="found.repos" />
      <list-pages v-if="found" :pages="found.pages" />
      <v-empty-state v-if="found && !found.count" :icon="mdiSourceRepository" :headline="q ? t('No repositories match “{q}”', { q }) : t('No repositories yet')" />
    </template>

    <explore-code v-else-if="tab === 'code'" />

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
              <v-chip v-if="o.mine" size="x-small" color="primary" variant="tonal" :text="t('Member')" />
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
      </v-card>
      <v-empty-state
        v-if="!(tab === 'orgs' ? orgs : people).length" class="sm:col-span-2 lg:col-span-3"
        :headline="q ? (tab === 'orgs' ? t('No organizations match “{q}”', { q }) : t('No people match “{q}”', { q })) : tab === 'orgs' ? t('No organizations yet') : t('No one has signed up yet')"
      />
    </div>
  </div>
</template>
