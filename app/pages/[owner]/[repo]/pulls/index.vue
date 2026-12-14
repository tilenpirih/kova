<script setup lang="ts">
import type { Repo } from '#shared/types/git'
import type { IssueSummary } from '#shared/types/issues'
import { mdiCheck, mdiPlus, mdiSourceMerge, mdiSourcePull } from '@mdi/js'

// A repo's pull requests: open, or closed (merged ones too). The state is in the URL.
const props = defineProps<{ repo: Repo }>()

const { t } = useI18n({ useScope: 'local' })
const { t: tg } = useI18n({ useScope: 'global' })

const { owner, name } = props.repo
const route = useRoute()
const router = useRouter()
const user = useUser()
useHead({ title: () => `Pull requests · ${owner}/${name}` })
const state = computed(() => String(route.query.state ?? 'open'))
const page = computed(() => route.query.page ? String(route.query.page) : undefined)
const { data } = await useFetch<{ counts: { open: number, closed: number }, pages: number, pulls: IssueSummary[] }>(`/api/repos/${owner}/${name}/pulls`, { query: { state, page } })
</script>

<template>
  <div class="overflow-auto">
    <div class="page-container py-6 flex flex-col gap-3">
      <div class="flex flex-wrap items-center gap-2">
        <v-btn-toggle :model-value="state" mandatory density="compact" variant="outlined" divided color="primary" @update:model-value="(s: string) => router.replace({ query: { state: s } })">
          <v-btn value="open" :prepend-icon="mdiSourcePull" :text="tg('{count} Open', { count: data?.counts.open ?? 0 })" />
          <v-btn value="closed" :prepend-icon="mdiCheck" :text="tg('{count} Closed', { count: data?.counts.closed ?? 0 })" />
        </v-btn-toggle>
        <v-spacer />
        <v-btn v-if="user && repo.branches.length > 1" :to="repoPath(owner, name, 'compare')" :prepend-icon="mdiPlus" color="primary" :text="t('New pull request')" />
      </div>
      <template v-if="data?.pulls.length">
        <v-card variant="outlined" class="border-outline-variant">
          <v-list class="py-0">
            <issue-row v-for="p in data.pulls" :key="p.number" :issue="p" />
          </v-list>
        </v-card>
        <list-pages :pages="data.pages" />
      </template>
      <v-empty-state
        v-else-if="data" :icon="state === 'open' ? mdiSourcePull : mdiSourceMerge" :headline="state === 'open' ? t('No open pull requests') : t('No closed pull requests')"
        :text="state !== 'open' ? undefined : repo.branches.length > 1 ? t('Push a branch, then open a pull request to merge it.') : t('Push a second branch to open a pull request from it.')"
      />
    </div>
  </div>
</template>

<i18n lang="json">
{
  "en": {
    "New pull request": "New pull request",
    "No closed pull requests": "No closed pull requests",
    "No open pull requests": "No open pull requests",
    "Push a branch, then open a pull request to merge it.": "Push a branch, then open a pull request to merge it.",
    "Push a second branch to open a pull request from it.": "Push a second branch to open a pull request from it."
  },
  "sl": {
    "New pull request": "Nova zahteva za združitev",
    "No closed pull requests": "Ni zaprtih zahtev za združitev",
    "No open pull requests": "Ni odprtih zahtev za združitev",
    "Push a branch, then open a pull request to merge it.": "Potisnite vejo, nato odprite zahtevo za združitev, da jo združite.",
    "Push a second branch to open a pull request from it.": "Potisnite drugo vejo, da iz nje odprete zahtevo za združitev."
  }
}
</i18n>
