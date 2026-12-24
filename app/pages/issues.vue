<script setup lang="ts">
import type { IssueSummary } from '#shared/types/issues'
import { mdiAccountArrowLeftOutline, mdiCheckCircleOutline, mdiEyeOutline, mdiPencilOutline } from '@mdi/js'

// Your issues and pull requests in every repo you can see: the ones you're on, the ones you opened, and the pull
// requests that wait for your review. Filters in the URL.
definePageMeta({ middleware: 'auth' })
const route = useRoute()
const router = useRouter()
const filter = computed(() => ({
  type: route.query.type === 'pulls' || route.query.filter === 'review' ? 'pulls' : 'issues',
  filter: String(route.query.filter ?? 'assigned'),
  state: String(route.query.state ?? 'open'),
  page: route.query.page ? String(route.query.page) : undefined,
}))
const pulls = computed(() => filter.value.type === 'pulls')
useHead({ title: () => pulls.value ? t('Your pull requests') : t('Your issues') })
const withQuery = (change: Record<string, string | undefined>) => ({ query: { ...route.query, page: undefined, ...change } })
// Only pull requests wait for a review.
const setType = (type: string) => router.replace(withQuery(type === 'pulls' ? { type } : { type: undefined, filter: route.query.filter === 'review' ? undefined : filter.value.filter }))
const { data, refresh } = await useLiveFetch<{ counts: { open: number, closed: number }, pages: number, issues: IssueSummary[] }>('/api/me/issues', { query: filter })
useRefreshOnReturn(refresh)

const empty = computed(() => {
  const open = filter.value.state === 'open'
  if (filter.value.filter === 'review')
    return open ? t('No pull requests wait for your review') : t('No closed pull requests waited for your review')
  if (filter.value.filter === 'created')
    return pulls.value ? (open ? t('No open pull requests opened by you') : t('No closed pull requests opened by you')) : open ? t('No open issues opened by you') : t('No closed issues opened by you')
  return pulls.value ? (open ? t('No open pull requests on you') : t('No closed pull requests on you')) : open ? t('No open issues on you') : t('No closed issues on you')
})
</script>

<template>
  <div class="page-container py-6 flex flex-col gap-3">
    <div class="flex flex-wrap items-center gap-x-6 gap-y-2">
      <h1 class="text-headline-small">
        {{ pulls ? t('Your pull requests') : t('Your issues') }}
      </h1>
      <v-btn-toggle :model-value="filter.type" mandatory density="compact" variant="outlined" divided color="primary" @update:model-value="setType">
        <v-btn value="issues" size="small" :text="t('Issues')" />
        <v-btn value="pulls" size="small" :text="t('Pull requests')" />
      </v-btn-toggle>
    </div>
    <v-tabs :model-value="filter.filter" density="compact" color="primary" class="max-w-full" @update:model-value="f => router.replace(withQuery({ filter: f === 'assigned' ? undefined : String(f) }))">
      <v-tab value="assigned" :prepend-icon="mdiAccountArrowLeftOutline" :text="t('On you')" />
      <v-tab value="created" :prepend-icon="mdiPencilOutline" :text="t('Opened by you')" />
      <v-tab v-if="pulls" value="review" :prepend-icon="mdiEyeOutline" :text="t('For your review')" />
    </v-tabs>
    <v-card variant="outlined" class="border-outline-variant">
      <list-states :counts="data?.counts" :state="filter.state" :kind="pulls ? 'pulls' : 'issues'" />
      <div v-if="data?.issues.length" @click="followLink">
        <issue-row v-for="i in data.issues" :key="`${i.owner}/${i.repo}#${i.number}`" :issue="i" show-repo />
      </div>
      <v-empty-state
        v-else-if="data" :icon="mdiCheckCircleOutline" :headline="empty"
        :text="filter.filter === 'assigned' && filter.state === 'open' ? t('Issues and pull requests someone assigns to you show up here, from every repository.') : undefined"
      />
    </v-card>
    <list-pages v-if="data" :pages="data.pages" />
  </div>
</template>
