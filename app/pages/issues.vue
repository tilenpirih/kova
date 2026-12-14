<script setup lang="ts">
import type { IssueSummary } from '#shared/types/issues'
import { mdiAccountArrowLeftOutline, mdiAlertCircleOutline, mdiCheckCircleOutline, mdiPencilOutline } from '@mdi/js'

const { t } = useI18n({ useScope: 'local' })
const { t: tg } = useI18n({ useScope: 'global' })

// Your issues in every repo you can see: the ones you're on, or the ones you opened. Filters in the URL.
definePageMeta({ middleware: 'auth' })
useHead({ title: tg('Your issues') })
const route = useRoute()
const router = useRouter()
const filter = computed(() => ({ filter: String(route.query.filter ?? 'assigned'), state: String(route.query.state ?? 'open'), page: route.query.page ? String(route.query.page) : undefined }))
const setFilter = (change: Record<string, string>) => router.replace({ query: { ...route.query, page: undefined, ...change } })
const { data } = await useFetch<{ counts: { open: number, closed: number }, pages: number, issues: IssueSummary[] }>('/api/me/issues', { query: filter })
</script>

<template>
  <div class="page-container py-6 flex flex-col gap-3">
    <h1 class="text-headline-small">
      {{ tg('Your issues') }}
    </h1>
    <div class="flex flex-wrap items-center gap-2">
      <v-btn-toggle :model-value="filter.filter" mandatory density="compact" variant="outlined" divided color="primary" @update:model-value="(f: string) => setFilter({ filter: f })">
        <v-btn value="assigned" :prepend-icon="mdiAccountArrowLeftOutline" :text="t('On you')" />
        <v-btn value="created" :prepend-icon="mdiPencilOutline" :text="t('Opened by you')" />
      </v-btn-toggle>
      <v-btn-toggle :model-value="filter.state" mandatory density="compact" variant="outlined" divided color="primary" @update:model-value="(state: string) => setFilter({ state })">
        <v-btn value="open" :prepend-icon="mdiAlertCircleOutline" :text="tg('{count} Open', { count: data?.counts.open ?? 0 })" />
        <v-btn value="closed" :prepend-icon="mdiCheckCircleOutline" :text="tg('{count} Closed', { count: data?.counts.closed ?? 0 })" />
      </v-btn-toggle>
    </div>
    <template v-if="data?.issues.length">
      <v-card variant="outlined" class="border-outline-variant">
        <v-list class="py-0">
          <issue-row v-for="i in data.issues" :key="`${i.owner}/${i.repo}#${i.number}`" :issue="i" show-repo />
        </v-list>
      </v-card>
      <list-pages :pages="data.pages" />
    </template>
    <v-empty-state
      v-else-if="data" :icon="mdiCheckCircleOutline"
      :headline="filter.filter === 'assigned' ? (filter.state === 'open' ? t('No open issues on you') : t('No closed issues on you')) : (filter.state === 'open' ? t('No open issues opened by you') : t('No closed issues opened by you'))"
      :text="filter.filter === 'assigned' && filter.state === 'open' ? t('Issues and pull requests someone assigns to you show up here, from every repository.') : undefined"
    />
  </div>
</template>

<i18n lang="json">
{
  "en": {
    "Issues and pull requests someone assigns to you show up here, from every repository.": "Issues and pull requests someone assigns to you show up here, from every repository.",
    "No closed issues on you": "No closed issues on you",
    "No closed issues opened by you": "No closed issues opened by you",
    "No open issues on you": "No open issues on you",
    "No open issues opened by you": "No open issues opened by you",
    "On you": "On you",
    "Opened by you": "Opened by you"
  },
  "sl": {
    "Issues and pull requests someone assigns to you show up here, from every repository.": "Tukaj so zadeve in zahteve za združitev, ki vam jih kdo dodeli, iz vseh repozitorijev.",
    "No closed issues on you": "Nobena zaprta zadeva ni dodeljena vam",
    "No closed issues opened by you": "Ni zaprtih zadev, ki ste jih odprli vi",
    "No open issues on you": "Nobena odprta zadeva ni dodeljena vam",
    "No open issues opened by you": "Ni odprtih zadev, ki ste jih odprli vi",
    "On you": "Dodeljeno vam",
    "Opened by you": "Odprli ste vi"
  }
}
</i18n>
