<script setup lang="ts">
import type { Insights, Repo } from '#shared/types/git'
import { mdiSourceCommit } from '@mdi/js'

// /owner/repo/insights: who commits and how much, and what the last weeks brought. From the commits page and ⌘K.
const props = defineProps<{ repo: Repo }>()

const route = useRoute()
const { owner, name } = props.repo
useHead({ title: () => `${t('Insights')} · ${owner}/${name}` })

const PERIODS = [{ value: 7, title: t('Week') }, { value: 30, title: t('Month') }, { value: 365, title: t('Year') }]
const days = computed(() => Number(route.query.days) || 30)
const { data, error } = await useFetch<Insights>(`/api/repos/${encodeURIComponent(owner)}/${name}/insights`, { query: { days } })
const { locale } = useI18n()
const number = (n: number) => n.toLocaleString(locale.value)
const tiles = computed(() => data.value && [
  { label: t('Pull requests merged'), value: data.value.recent.pullsMerged, to: { path: repoPath(owner, name, 'pulls'), query: { state: 'closed' } } },
  { label: t('Pull requests opened'), value: data.value.recent.pullsOpened, to: repoPath(owner, name, 'pulls') },
  { label: t('Issues closed'), value: data.value.recent.issuesClosed, to: { path: repoPath(owner, name, 'issues'), query: { state: 'closed' } } },
  { label: t('Issues opened'), value: data.value.recent.issuesOpened, to: repoPath(owner, name, 'issues') },
])
const most = computed(() => data.value?.people[0]?.commits ?? 1)
</script>

<template>
  <div class="overflow-auto">
    <div v-if="data" class="page-container py-6 flex flex-col gap-6">
      <section class="flex flex-col gap-3">
        <div class="flex flex-wrap items-center gap-3">
          <h2 class="text-title-medium flex-1">
            {{ t('Issues and pull requests') }}
          </h2>
          <v-btn-toggle :model-value="days" mandatory density="compact" variant="outlined" divided color="primary" :aria-label="t('Period')">
            <v-btn v-for="p in PERIODS" :key="p.value" :value="p.value" :text="p.title" @click="navigateTo({ query: { days: p.value === 30 ? undefined : p.value } }, { replace: true })" />
          </v-btn-toggle>
        </div>
        <div class="grid grid-cols-2 md:grid-cols-4 gap-3">
          <v-card v-for="tile in tiles" :key="tile.label" :to="tile.to" variant="outlined" class="border-outline-variant px-4 py-3">
            <div class="text-body-medium text-medium-emphasis">
              {{ tile.label }}
            </div>
            <div class="text-headline-small font-600">
              {{ number(tile.value) }}
            </div>
          </v-card>
        </div>
      </section>

      <template v-if="data.commits">
        <section class="flex flex-col gap-3">
          <h2 class="text-title-medium">
            {{ t('Commits a week') }}
          </h2>
          <v-card variant="outlined" class="border-outline-variant pl-3 pr-4 pt-6 pb-2">
            <week-bars :weeks="data.weeks" :start="data.start" />
          </v-card>
        </section>
        <section class="flex flex-col gap-3">
          <div>
            <h2 class="text-title-medium">
              {{ t('Contributors') }}
            </h2>
            <p class="text-body-medium text-medium-emphasis">
              {{ t('{count} person | {count} people', data.count) }} · {{ t('{n} commit on {branch}, without merges | {n} commits on {branch}, without merges', { n: number(data.commits), branch: data.branch! }, data.commits) }}
            </p>
          </div>
          <v-card variant="outlined" class="border-outline-variant" @click="followLink">
            <a v-for="p in data.people" :key="p.name" :href="`${repoPath(owner, name, 'commits')}?author=${encodeURIComponent(p.name)}`" class="row-link hairline-b flex items-center gap-3 px-4 py-2.5">
              <user-avatar :name="p.name" :size="28" />
              <span class="w-32 sm:w-52 truncate text-title-small">{{ p.name }}</span>
              <span class="flex-1 flex items-center gap-2 min-w-0">
                <span class="h-2 min-w-[2px] rounded-r bg-primary" :style="{ width: `calc((100% - 7ch) * ${p.commits / most})` }" />
                <span class="text-body-medium">{{ number(p.commits) }}</span>
              </span>
            </a>
          </v-card>
          <p v-if="data.count > data.people.length" class="text-body-small text-medium-emphasis">
            {{ t('The {count} with the most commits.', { count: data.people.length }) }}
          </p>
        </section>
      </template>
      <v-empty-state v-else :icon="mdiSourceCommit" :headline="t('No commits yet')" />
    </div>
    <v-alert v-else-if="error" type="warning" variant="tonal" class="m-6" :text="errorMessage(error)" />
  </div>
</template>
