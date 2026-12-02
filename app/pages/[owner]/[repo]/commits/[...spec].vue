<script setup lang="ts">
import type { Commit, Repo } from '#shared/types/git'
import { mdiChevronLeft, mdiChevronRight, mdiFileTreeOutline } from '@mdi/js'

// /owner/repo/commits/<ref>/<path>: the history of a branch, or of one file or directory on it.
const props = defineProps<{ repo: Repo }>()
const route = useRoute()
const { owner, name } = props.repo

const spec = computed(() => [route.params.spec].flat().join('/') || props.repo.defaultBranch || '')
const page = computed(() => Number(route.query.page) || 1)
const { data, error } = await useFetch(`/api/repos/${owner}/${name}/commits`, { query: { spec, page } })
useHead({ title: () => `Commits · ${owner}/${name}` })

const days = computed(() => {
  const groups: { day: string, commits: Commit[] }[] = []
  for (const c of data.value?.commits ?? []) {
    const d = authorDay(c.date)
    if (groups.at(-1)?.day !== d)
      groups.push({ day: d, commits: [] })
    groups.at(-1)!.commits.push(c)
  }
  return groups
})
const onRefChange = (ref: string) => navigateTo(repoPath(owner, name, 'commits', ref, data.value?.path))
</script>

<template>
  <div class="overflow-auto">
    <div class="page-container py-4 flex flex-col gap-4">
      <div class="flex flex-wrap items-center gap-3">
        <ref-select class="max-w-80" :repo="repo" :current="data?.ref" @change="onRefChange" />
        <span v-if="data?.path" class="text-title-small">History of {{ data.path }}</span>
      </div>
      <v-alert v-if="error" type="warning" variant="tonal" :text="error.statusMessage || 'Not found'" />
      <section v-for="g in days" :key="g.day" class="flex flex-col gap-2">
        <h2 class="text-label-large text-medium-emphasis">
          Commits on {{ g.day }}
        </h2>
        <!-- Plain rows, not v-list-items with a v-btn each: 50 rows of 8 components made the page's render the server's
             slowest after blame. One click handler takes the links (followLink); links stay side by side, never nested. -->
        <v-card variant="outlined" class="border-outline-variant">
          <div @click="followLink">
            <div v-for="c in g.commits" :key="c.sha" class="commit hairline-b">
              <div class="min-w-0 flex-1">
                <div class="text-title-small">
                  <a :href="repoPath(owner, name, 'commit', c.sha)" class="text-on-surface no-underline hover:underline">{{ c.subject }}</a>
                  <check-icon :state="data?.checks[c.sha]" class="ml-1 align-text-bottom" />
                </div>
                <div class="text-body-medium text-medium-emphasis">
                  {{ c.author }} committed <span :title="fullDate(c.date)">{{ timeAgo(c.date) }}</span>
                </div>
              </div>
              <a :href="repoPath(owner, name, 'commit', c.sha)" class="font-code text-body-small text-medium-emphasis no-underline hover:underline">{{ c.sha.slice(0, 7) }}</a>
              <a :href="repoPath(owner, name, 'tree', c.sha)" class="browse" aria-label="Browse files at this commit" title="Browse files at this commit">
                <svg viewBox="0 0 24 24" aria-hidden="true"><path :d="mdiFileTreeOutline" /></svg>
              </a>
            </div>
          </div>
        </v-card>
      </section>
      <div v-if="page > 1 || data?.more" class="flex justify-center gap-2">
        <v-btn :disabled="page <= 1" :to="{ query: { page: page - 1 } }" :prepend-icon="mdiChevronLeft" variant="outlined" text="Newer" />
        <v-btn :disabled="!data?.more" :to="{ query: { page: page + 1 } }" :append-icon="mdiChevronRight" variant="outlined" text="Older" />
      </div>
    </div>
  </div>
</template>

<style scoped>
.commit {
  display: flex;
  align-items: center;
  gap: 0.75rem;
  min-height: 64px;
  padding: 0.5rem 0.5rem 0.5rem 1rem;
}
.commit:last-child {
  border-bottom: none;
}
/* A small text v-btn's look: a round hover, the icon in medium emphasis. */
.browse {
  display: inline-flex;
  flex: none;
  align-items: center;
  justify-content: center;
  width: 36px;
  height: 36px;
  border-radius: 50%;
  color: rgba(var(--v-theme-on-surface), var(--v-medium-emphasis-opacity));
}
.browse:hover {
  background: rgba(var(--v-theme-on-surface), var(--v-hover-opacity));
}
.browse:focus-visible {
  outline: 2px solid rgb(var(--v-theme-primary));
}
.browse svg {
  width: 20px;
  height: 20px;
  fill: currentColor;
}
</style>
