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
        <v-card variant="outlined" class="border-outline-variant">
          <v-list class="py-0">
            <!-- Links side by side, not the row as one: a link inside a link is invalid HTML, and the browser splits it. -->
            <v-list-item v-for="c in g.commits" :key="c.sha" class="hairline-b">
              <v-list-item-title class="text-title-small">
                <nuxt-link :to="repoPath(owner, name, 'commit', c.sha)" class="text-on-surface no-underline hover:underline">
                  {{ c.subject }}
                </nuxt-link>
                <check-icon :state="data?.checks[c.sha]" class="ml-1 align-text-bottom" />
              </v-list-item-title>
              <v-list-item-subtitle>
                {{ c.author }} committed <span :title="fullDate(c.date)">{{ timeAgo(c.date) }}</span>
              </v-list-item-subtitle>
              <template #append>
                <nuxt-link :to="repoPath(owner, name, 'commit', c.sha)" class="font-code text-body-small text-medium-emphasis mr-2 no-underline hover:underline">
                  {{ c.sha.slice(0, 7) }}
                </nuxt-link>
                <v-btn :to="repoPath(owner, name, 'tree', c.sha)" :icon="mdiFileTreeOutline" size="small" variant="text" aria-label="Browse files at this commit" />
              </template>
            </v-list-item>
          </v-list>
        </v-card>
      </section>
      <div v-if="page > 1 || data?.more" class="flex justify-center gap-2">
        <v-btn :disabled="page <= 1" :to="{ query: { page: page - 1 } }" :prepend-icon="mdiChevronLeft" variant="outlined" text="Newer" />
        <v-btn :disabled="!data?.more" :to="{ query: { page: page + 1 } }" :append-icon="mdiChevronRight" variant="outlined" text="Older" />
      </div>
    </div>
  </div>
</template>
