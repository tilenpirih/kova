<script setup lang="ts">
import { mdiAccountGroupOutline, mdiCompassOutline, mdiMagnify, mdiPlus, mdiPulse, mdiSourceRepository, mdiTimerOutline } from '@mdi/js'

// Signed in: your repositories, with your organizations beside them. Otherwise: what's public.
useHead({ title: t('Home') })
const user = useUser()
const { data: orgs } = await useFetch('/api/me/orgs', { immediate: !!user.value, default: () => [] })
// Signed in: what happened in the repos you watch, or your repositories; the tab is in the URL.
const route = useRoute()
const tab = computed({
  get: () => route.query.tab === 'repos' || !user.value ? 'repos' : 'activity',
  set: t => navigateTo({ query: { tab: t === 'activity' ? undefined : t } }, { replace: true }),
})
// Those you have a role in; signed out, every public one. The search and the page are in the URL.
const search = useQuerySearch()
const { data: found } = await useFetch('/api/explore', { query: computed(() => ({ mine: user.value ? '' : undefined, q: route.query.q, page: route.query.page })) })
const ROLES: Record<string, string> = { owner: t('Owner'), member: t('Member') }
</script>

<template>
  <div class="page-container py-6 grid gap-6 lg:grid-cols-[16rem_minmax(0,1fr)]">
    <aside v-if="user" class="flex flex-col gap-3 order-2 lg:order-1">
      <div class="flex items-center">
        <h2 class="text-title-small flex-1">
          {{ t('Your organizations') }}
        </h2>
        <v-btn to="/orgs/new" :icon="mdiPlus" size="small" variant="text" :aria-label="t('New organization')" />
      </div>
      <v-list v-if="orgs.length" density="compact" class="py-0 bg-transparent">
        <v-list-item v-for="o in orgs" :key="o.name" :to="`/${o.name}`" rounded="lg">
          <template #prepend>
            <v-avatar color="tertiary" size="28" rounded="lg" class="text-label-large">
              {{ o.name[0]!.toUpperCase() }}
            </v-avatar>
          </template>
          <v-list-item-title>{{ o.name }}</v-list-item-title>
          <template #append>
            <span class="text-label-small text-medium-emphasis">{{ ROLES[o.role] ?? o.role }}</span>
          </template>
        </v-list-item>
      </v-list>
      <p v-else class="text-body-small text-medium-emphasis">
        {{ t('You\'re not in any organization yet.') }}
      </p>
      <v-divider />
      <v-list density="compact" class="py-0 bg-transparent" nav role="group">
        <v-list-item to="/explore?tab=orgs" :prepend-icon="mdiAccountGroupOutline" :title="t('All organizations')" rounded="lg" />
        <v-list-item to="/explore" :prepend-icon="mdiCompassOutline" :title="t('Explore')" rounded="lg" />
        <v-list-item to="/time" :prepend-icon="mdiTimerOutline" :title="t('Time tracking')" rounded="lg" />
      </v-list>
    </aside>

    <section class="flex flex-col gap-4 min-w-0 order-1 lg:order-2" :class="{ 'lg:col-span-2': !user }">
      <div class="flex items-center gap-2">
        <h1 class="text-headline-small" :class="{ 'sr-only': user }">
          {{ user ? t('Home') : t('Explore') }}
        </h1>
        <v-tabs v-if="user" v-model="tab" density="compact" color="primary" class="min-w-0">
          <v-tab value="activity" :prepend-icon="mdiPulse" :text="t('Activity')" />
          <v-tab value="repos" :prepend-icon="mdiSourceRepository" :text="`${t('Repositories')} ${route.query.q ? '' : found?.count ?? ''}`" />
        </v-tabs>
        <v-spacer />
        <!-- Its word only from sm up: on a phone the tabs need the room. -->
        <v-btn v-if="user" to="/new" :prepend-icon="mdiPlus" color="primary" class="shrink-0 icon-on-phone" :text="t('New')" :aria-label="t('New')" />
      </div>
      <activity-feed v-if="tab === 'activity'" />
      <template v-else>
        <v-text-field
          v-if="route.query.q || (found && found.pages > 1)" v-model="search" :prepend-inner-icon="mdiMagnify" data-search :placeholder="t('Search repositories')" :aria-label="t('Search repositories')"
          density="compact" hide-details clearable class="flex-none sm:max-w-120"
        />
        <repo-list v-if="found?.repos.length" :repos="found.repos" />
        <list-pages v-if="found" :pages="found.pages" />
        <v-empty-state v-if="route.query.q && found && !found.count" :icon="mdiMagnify" :headline="t('No repositories match “{q}”', { q: String(route.query.q) })" />
        <v-empty-state
          v-else-if="found && !found.count" :icon="mdiSourceRepository" :headline="t('No repositories yet')"
          :text="user ? t('Create one, or adopt repositories already on disk in Site administration.') : t('Sign in to see private repositories.')"
        >
          <template v-if="user" #actions>
            <v-btn to="/explore" variant="outlined" :prepend-icon="mdiCompassOutline" :text="t('Explore')" />
          </template>
        </v-empty-state>
      </template>
    </section>
  </div>
</template>
