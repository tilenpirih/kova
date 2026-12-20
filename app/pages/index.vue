<script setup lang="ts">
import { mdiAccountGroupOutline, mdiCompassOutline, mdiPlus, mdiPulse, mdiSourceRepository, mdiTimerOutline } from '@mdi/js'

// Signed in: your repositories, with your organizations beside them. Otherwise: what's public.
useHead({ title: t('Home') })
const user = useUser()
const { data: repos } = await useFetch('/api/repos')
const { data: orgs } = await useFetch('/api/me/orgs', { immediate: !!user.value, default: () => [] })
// Signed in: what happened in the repos you watch, or your repositories; the tab is in the URL.
const route = useRoute()
const tab = computed({
  get: () => route.query.tab === 'repos' || !user.value ? 'repos' : 'activity',
  set: t => navigateTo({ query: { ...route.query, tab: t === 'activity' ? undefined : t } }, { replace: true }),
})
</script>

<template>
  <div class="page-container py-6 grid gap-6 lg:grid-cols-[16rem_minmax(0,1fr)]">
    <aside v-if="user" class="flex flex-col gap-3 order-2 lg:order-1">
      <div class="flex items-center">
        <h2 class="text-title-small flex-1">
          {{ t('Your organizations') }}
        </h2>
        <app-btn to="/orgs/new" :icon="mdiPlus" size="small" variant="text" :aria-label="t('New organization')" />
      </div>
      <app-list v-if="orgs.length" density="compact" class="py-0 bg-transparent">
        <app-list-item v-for="o in orgs" :key="o.name" :to="`/${o.name}`" rounded="lg">
          <template #prepend>
            <app-avatar color="tertiary" size="28" rounded="lg" class="text-label-large">
              {{ o.name[0]!.toUpperCase() }}
            </app-avatar>
          </template>
          <div class="list-item-title">
            {{ o.name }}
          </div>
          <template #append>
            <span class="text-label-small text-medium-emphasis">{{ o.role }}</span>
          </template>
        </app-list-item>
      </app-list>
      <p v-else class="text-body-small text-medium-emphasis">
        {{ t('You\'re not in any organization yet.') }}
      </p>
      <hr class="divider">
      <app-list density="compact" class="py-0 bg-transparent" nav>
        <app-list-item to="/explore?tab=orgs" :prepend-icon="mdiAccountGroupOutline" :title="t('All organizations')" rounded="lg" />
        <app-list-item to="/explore" :prepend-icon="mdiCompassOutline" :title="t('Explore')" rounded="lg" />
        <app-list-item to="/time" :prepend-icon="mdiTimerOutline" :title="t('Time tracking')" rounded="lg" />
      </app-list>
    </aside>

    <section class="flex flex-col gap-4 min-w-0 order-1 lg:order-2" :class="{ 'lg:col-span-2': !user }">
      <div class="flex items-center gap-2">
        <h1 v-if="!user" class="text-headline-small">
          {{ t('Explore') }}
        </h1>
        <app-tabs v-else v-model="tab" density="compact" color="primary" class="min-w-0">
          <app-tab value="activity" :prepend-icon="mdiPulse" :text="t('Activity')" />
          <app-tab value="repos" :prepend-icon="mdiSourceRepository" :text="`${t('Repositories')} ${repos?.length ?? ''}`" />
        </app-tabs>
        <div class="flex-grow-1" />
        <!-- Its word only from sm up: on a phone the tabs need the room. -->
        <app-btn v-if="user" to="/new" :prepend-icon="mdiPlus" color="primary" class="shrink-0" :aria-label="t('New')">
          <span class="hidden sm:inline">{{ t('New') }}</span>
        </app-btn>
      </div>
      <activity-feed v-if="tab === 'activity'" />
      <template v-else>
        <repo-list v-if="repos?.length" :repos="repos" />
        <app-empty-state
          v-else :icon="mdiSourceRepository" :headline="t('No repositories yet')"
          :text="user ? t('Create one, or adopt repositories already on disk in Site administration.') : t('Sign in to see private repositories.')"
        />
      </template>
    </section>
  </div>
</template>
