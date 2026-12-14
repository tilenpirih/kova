<script setup lang="ts">
import type { Commit, Repo } from '#shared/types/git'
import { mdiChevronLeft, mdiChevronRight } from '@mdi/js'

// /owner/repo/commits/<ref>/<path>: the history of a branch, or of one file or directory on it.
const props = defineProps<{ repo: Repo }>()

const { t } = useI18n({ useScope: 'local' })
const { t: tg } = useI18n({ useScope: 'global' })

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
    <div class="page-container py-6 flex flex-col gap-4">
      <div class="flex flex-wrap items-center gap-3">
        <ref-select class="max-w-80" :repo="repo" :current="data?.ref" @change="onRefChange" />
        <span v-if="data?.path" class="text-title-small">{{ t('History of {path}', { path: data.path }) }}</span>
      </div>
      <v-alert v-if="error" type="warning" variant="tonal" :text="errorMessage(error)" />
      <section v-for="g in days" :key="g.day" class="flex flex-col gap-2">
        <h2 class="text-label-large text-medium-emphasis">
          {{ t('Commits on {day}', { day: g.day }) }}
        </h2>
        <!-- Plain rows, not v-list-items with a v-btn each: 50 rows of 8 components made the page's render the server's
             slowest after blame. One click handler takes the links (followLink); links stay side by side, never nested. -->
        <v-card variant="outlined" class="border-outline-variant">
          <div @click="followLink">
            <div v-for="c in g.commits" :key="c.sha" class="flex items-center min-h-12 px-4 py-1 hairline-b text-[rgba(var(--v-theme-on-surface),var(--v-high-emphasis-opacity))]">
              <div class="min-w-0 flex-1">
                <div class="text-title-small">
                  <a :href="repoPath(owner, name, 'commit', c.sha)" class="text-on-surface no-underline hover:underline">{{ c.subject }}</a>
                  <check-icon :state="data?.checks[c.sha]" class="ml-1 align-text-bottom" />
                </div>
                <div class="text-[.875rem] leading-4 tracking-[.0178571em] opacity-[var(--v-medium-emphasis-opacity)]">
                  <span :title="fullDate(c.date)">{{ tg('{name} committed {when}', { name: c.author, when: timeAgo(c.date) }) }}</span>
                </div>
              </div>
              <a :href="repoPath(owner, name, 'commit', c.sha)" class="font-code text-body-small text-medium-emphasis mr-2 no-underline hover:underline">{{ c.sha.slice(0, 7) }}</a>
              <a
                :href="repoPath(owner, name, 'tree', c.sha)" :aria-label="t('Browse files at this commit')" :title="t('Browse files at this commit')"
                class="inline-flex flex-none items-center justify-center size-10 rounded-full text-inherit hover:bg-on-surface/4 focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-primary"
              >
                <i class="i-mdiFileTreeOutline size-[18px]" />
              </a>
            </div>
          </div>
        </v-card>
      </section>
      <div v-if="page > 1 || data?.more" class="flex justify-center gap-2">
        <v-btn :disabled="page <= 1" :to="{ query: { page: page - 1 } }" :prepend-icon="mdiChevronLeft" variant="outlined" :text="t('Newer')" />
        <v-btn :disabled="!data?.more" :to="{ query: { page: page + 1 } }" :append-icon="mdiChevronRight" variant="outlined" :text="t('Older')" />
      </div>
    </div>
  </div>
</template>

<i18n lang="json">
{
  "en": {
    "Browse files at this commit": "Browse files at this commit",
    "Commits on {day}": "Commits on {day}",
    "History of {path}": "History of {path}",
    "Newer": "Newer",
    "Older": "Older"
  },
  "sl": {
    "Browse files at this commit": "Brskaj po datotekah v tem commitu",
    "Commits on {day}": "Commiti dne {day}",
    "History of {path}": "Zgodovina {path}",
    "Newer": "Novejše",
    "Older": "Starejše"
  }
}
</i18n>
