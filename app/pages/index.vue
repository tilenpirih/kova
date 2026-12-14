<script setup lang="ts">
import { mdiAccountGroupOutline, mdiCompassOutline, mdiPlus, mdiPulse, mdiSourceRepository, mdiTimerOutline } from '@mdi/js'

const { t } = useI18n({ useScope: 'local' })
const { t: tg } = useI18n({ useScope: 'global' })

// Signed in: your repositories, with your organizations beside them. Otherwise: what's public.
useHead({ title: tg('Home') })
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
        <v-btn to="/orgs/new" :icon="mdiPlus" size="small" variant="text" :aria-label="tg('New organization')" />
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
            <span class="text-label-small text-medium-emphasis">{{ o.role }}</span>
          </template>
        </v-list-item>
      </v-list>
      <p v-else class="text-body-small text-medium-emphasis">
        {{ t('You\'re not in any organization yet.') }}
      </p>
      <v-divider />
      <v-list density="compact" class="py-0 bg-transparent" nav>
        <v-list-item to="/explore?tab=orgs" :prepend-icon="mdiAccountGroupOutline" :title="t('All organizations')" rounded="lg" />
        <v-list-item to="/explore" :prepend-icon="mdiCompassOutline" :title="tg('Explore')" rounded="lg" />
        <v-list-item to="/time" :prepend-icon="mdiTimerOutline" :title="tg('Time tracking')" rounded="lg" />
      </v-list>
    </aside>

    <section class="flex flex-col gap-4 min-w-0 order-1 lg:order-2" :class="{ 'lg:col-span-2': !user }">
      <div class="flex items-center gap-2">
        <h1 v-if="!user" class="text-headline-small">
          {{ tg('Explore') }}
        </h1>
        <v-tabs v-else v-model="tab" density="compact" color="primary" class="min-w-0">
          <v-tab value="activity" :prepend-icon="mdiPulse" :text="t('Activity')" />
          <v-tab value="repos" :prepend-icon="mdiSourceRepository" :text="`${tg('Repositories')} ${repos?.length ?? ''}`" />
        </v-tabs>
        <v-spacer />
        <!-- Its word only from sm up: on a phone the tabs need the room. -->
        <v-btn v-if="user" to="/new" :prepend-icon="mdiPlus" color="primary" class="shrink-0" :aria-label="t('New')">
          <span class="hidden sm:inline">{{ t('New') }}</span>
        </v-btn>
      </div>
      <activity-feed v-if="tab === 'activity'" />
      <template v-else>
        <repo-list v-if="repos?.length" :repos="repos" />
        <v-empty-state
          v-else :icon="mdiSourceRepository" :headline="tg('No repositories yet')"
          :text="user ? t('Create one, or adopt repositories already on disk in Site administration.') : t('Sign in to see private repositories.')"
        />
      </template>
    </section>
  </div>
</template>

<i18n lang="json">
{
  "en": {
    "Activity": "Activity",
    "All organizations": "All organizations",
    "Create one, or adopt repositories already on disk in Site administration.": "Create one, or adopt repositories already on disk in Site administration.",
    "New": "New",
    "Sign in to see private repositories.": "Sign in to see private repositories.",
    "You're not in any organization yet.": "You're not in any organization yet.",
    "Your organizations": "Your organizations"
  },
  "sl": {
    "Activity": "Dejavnost",
    "All organizations": "Vse organizacije",
    "Create one, or adopt repositories already on disk in Site administration.": "Ustvarite ga ali pa v Skrbništvu strani prevzemite repozitorije, ki so že na disku.",
    "New": "Novo",
    "Sign in to see private repositories.": "Prijavite se, da vidite zasebne repozitorije.",
    "You're not in any organization yet.": "Niste še v nobeni organizaciji.",
    "Your organizations": "Vaše organizacije"
  }
}
</i18n>
