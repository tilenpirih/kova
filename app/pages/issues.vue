<script setup lang="ts">
import type { IssueSummary } from '#shared/types/issues'
import { mdiAccountArrowLeftOutline, mdiAlertCircleOutline, mdiCheckCircleOutline, mdiPencilOutline } from '@mdi/js'

// Your issues in every repo you can see: the ones you're on, or the ones you opened. Filters in the URL.
definePageMeta({ middleware: 'auth' })
useHead({ title: t('Your issues') })
const route = useRoute()
const router = useRouter()
const filter = computed(() => ({ filter: String(route.query.filter ?? 'assigned'), state: String(route.query.state ?? 'open'), page: route.query.page ? String(route.query.page) : undefined }))
const setFilter = (change: Record<string, string>) => router.replace({ query: { ...route.query, page: undefined, ...change } })
const { data } = await useFetch<{ counts: { open: number, closed: number }, pages: number, issues: IssueSummary[] }>('/api/me/issues', { query: filter })
</script>

<template>
  <div class="page-container py-6 flex flex-col gap-3">
    <h1 class="text-headline-small">
      {{ t('Your issues') }}
    </h1>
    <div class="flex flex-wrap items-center gap-2">
      <app-btn-toggle :model-value="filter.filter" mandatory density="compact" variant="outlined" divided color="primary" @update:model-value="(f: string) => setFilter({ filter: f })">
        <app-btn value="assigned" :prepend-icon="mdiAccountArrowLeftOutline" :text="t('On you')" />
        <app-btn value="created" :prepend-icon="mdiPencilOutline" :text="t('Opened by you')" />
      </app-btn-toggle>
      <app-btn-toggle :model-value="filter.state" mandatory density="compact" variant="outlined" divided color="primary" @update:model-value="(state: string) => setFilter({ state })">
        <app-btn value="open" :prepend-icon="mdiAlertCircleOutline" :text="t('{count} Open', { count: data?.counts.open ?? 0 })" />
        <app-btn value="closed" :prepend-icon="mdiCheckCircleOutline" :text="t('{count} Closed', { count: data?.counts.closed ?? 0 })" />
      </app-btn-toggle>
    </div>
    <template v-if="data?.issues.length">
      <app-card variant="outlined" class="border-outline-variant">
        <app-list class="py-0">
          <issue-row v-for="i in data.issues" :key="`${i.owner}/${i.repo}#${i.number}`" :issue="i" show-repo />
        </app-list>
      </app-card>
      <list-pages :pages="data.pages" />
    </template>
    <app-empty-state
      v-else-if="data" :icon="mdiCheckCircleOutline"
      :headline="filter.filter === 'assigned' ? (filter.state === 'open' ? t('No open issues on you') : t('No closed issues on you')) : (filter.state === 'open' ? t('No open issues opened by you') : t('No closed issues opened by you'))"
      :text="filter.filter === 'assigned' && filter.state === 'open' ? t('Issues and pull requests someone assigns to you show up here, from every repository.') : undefined"
    />
  </div>
</template>
