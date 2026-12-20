<script setup lang="ts">
import type { Repo } from '#shared/types/git'
import type { IssueSummary } from '#shared/types/issues'
import { mdiCheck, mdiPlus, mdiSourceMerge, mdiSourcePull } from '@mdi/js'

// A repo's pull requests: open, or closed (merged ones too). The state is in the URL.
const props = defineProps<{ repo: Repo }>()

const { owner, name } = props.repo
const route = useRoute()
const router = useRouter()
const user = useUser()
useHead({ title: () => `${t('Pull requests')} · ${owner}/${name}` })
const state = computed(() => String(route.query.state ?? 'open'))
const page = computed(() => route.query.page ? String(route.query.page) : undefined)
const { data } = await useFetch<{ counts: { open: number, closed: number }, pages: number, pulls: IssueSummary[] }>(`/api/repos/${owner}/${name}/pulls`, { query: { state, page } })
</script>

<template>
  <div class="overflow-auto">
    <div class="page-container py-6 flex flex-col gap-3">
      <div class="flex flex-wrap items-center gap-2">
        <app-btn-toggle :model-value="state" mandatory density="compact" variant="outlined" divided color="primary" @update:model-value="(s: string) => router.replace({ query: { state: s } })">
          <app-btn value="open" :prepend-icon="mdiSourcePull" :text="t('{count} Open', { count: data?.counts.open ?? 0 })" />
          <app-btn value="closed" :prepend-icon="mdiCheck" :text="t('{count} Closed', { count: data?.counts.closed ?? 0 })" />
        </app-btn-toggle>
        <div class="flex-grow-1" />
        <app-btn v-if="user && repo.branches.length > 1" :to="repoPath(owner, name, 'compare')" :prepend-icon="mdiPlus" color="primary" :text="t('New pull request')" />
      </div>
      <template v-if="data?.pulls.length">
        <app-card variant="outlined" class="border-outline-variant">
          <app-list class="py-0">
            <issue-row v-for="p in data.pulls" :key="p.number" :issue="p" />
          </app-list>
        </app-card>
        <list-pages :pages="data.pages" />
      </template>
      <app-empty-state
        v-else-if="data" :icon="state === 'open' ? mdiSourcePull : mdiSourceMerge" :headline="state === 'open' ? t('No open pull requests') : t('No closed pull requests')"
        :text="state !== 'open' ? undefined : repo.branches.length > 1 ? t('Push a branch, then open a pull request to merge it.') : t('Push a second branch to open a pull request from it.')"
      />
    </div>
  </div>
</template>
