<script setup lang="ts">
import type { Commit, Repo } from '#shared/types/git'
import { mdiChartBar, mdiChevronLeft, mdiChevronRight, mdiMagnify } from '@mdi/js'

// /owner/repo/commits/<ref>/<path>: the history of a branch, or of one file or directory on it; ?q= searches the
// messages (or finds a SHA), ?author= shows one person's.
const props = defineProps<{ repo: Repo }>()

const route = useRoute()
const router = useRouter()
const { owner, name } = props.repo

const spec = computed(() => [route.params.spec].flat().join('/') || props.repo.defaultBranch || '')
const page = computed(() => Number(route.query.page) || 1)
const [q, author] = ['q', 'author'].map(key => computed(() => route.query[key] ? String(route.query[key]) : undefined))
const { data, error } = await useFetch(`/api/repos/${owner}/${name}/commits`, { query: { spec, page, q, author } })
const search = useQuerySearch()
const here = (change: Record<string, string | undefined>) => router.resolve({ path: route.path, query: { ...route.query, page: undefined, ...change } }).fullPath
useHead({
  title: () => `${t('Commits')} · ${owner}/${name}`,
  link: () => [{ rel: 'alternate', type: 'application/atom+xml', title: t('Commits'), href: `/${owner}/${name}/commits.atom?ref=${encodeURIComponent(data.value?.ref ?? '')}` }],
})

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
// Once for all rows, not a component and a resolved link in each: "{name} committed {when}" in its pieces, and a link
// to each person's commits.
const sentence = t('{name} committed {when}', { name: '{name}', when: '{when}' }).split(/(\{\w+\})/)
const byAuthor = computed(() => Object.fromEntries([...new Set(data.value?.commits.map(c => c.author))].map(a => [a, here({ author: a })])))
const onRefChange = (ref: string) => navigateTo(repoPath(owner, name, 'commits', ref, data.value?.path))
</script>

<template>
  <div class="overflow-auto">
    <div class="page-container py-6 flex flex-col gap-4">
      <div class="flex flex-wrap items-center gap-3">
        <ref-select class="max-w-80" :repo="repo" :current="data?.ref" @change="onRefChange" />
        <span v-if="data?.path" class="text-title-small">{{ t('History of {path}', { path: data.path }) }}</span>
        <v-chip v-if="author" closable :close-label="t('Remove {name}', { name: author })" :text="t('By {name}', { name: author })" @click:close="router.push(here({ author: undefined }))" />
        <v-text-field
          v-model="search" :prepend-inner-icon="mdiMagnify" data-search :placeholder="t('Search messages, or a SHA')" :aria-label="t('Search commits')" density="compact" hide-details clearable
          class="w-full sm:w-auto sm:basis-56 sm:max-w-80 sm:ml-auto"
        />
        <v-btn :to="repoPath(owner, name, 'insights')" :prepend-icon="mdiChartBar" variant="outlined" class="icon-on-phone" :text="t('Insights')" :aria-label="t('Insights')" />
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
            <div v-for="c in g.commits" :key="c.sha" class="flex items-center gap-3 min-h-12 pl-4 pr-2 py-1.5 hairline-b text-[rgba(var(--v-theme-on-surface),var(--v-high-emphasis-opacity))]">
              <user-avatar :name="c.author" :size="28" />
              <div class="min-w-0 flex-1">
                <div class="text-title-small break-words">
                  <a data-row :href="repoPath(owner, name, 'commit', c.sha)" class="text-on-surface no-underline hover:underline">{{ c.subject }}</a>
                  <check-icon :state="data?.checks[c.sha]" class="ml-1 align-text-bottom" />
                  <i
                    v-if="data?.verified[c.sha]" class="i-mdiCheckDecagram size-4 ml-1 align-text-bottom text-success" role="img" :aria-label="t('Verified')"
                    :title="t('Verified: signed by {name}', { name: data.verified[c.sha]! })"
                  />
                </div>
                <div class="text-[.875rem] leading-4 tracking-[.0178571em] opacity-[var(--v-medium-emphasis-opacity)]">
                  <template v-for="piece in sentence" :key="piece">
                    <a v-if="piece === '{name}'" :href="byAuthor[c.author]" class="text-inherit no-underline hover:underline" :title="t('Commits by {name}', { name: c.author })">{{ c.author }}</a>
                    <span v-else-if="piece === '{when}'" :title="fullDate(c.date)">{{ timeAgo(c.date) }}</span>
                    <template v-else>
                      {{ piece }}
                    </template>
                  </template>
                </div>
              </div>
              <a :href="repoPath(owner, name, 'commit', c.sha)" class="font-code text-body-small text-medium-emphasis no-underline hover:underline">{{ c.sha.slice(0, 7) }}</a>
              <a
                :href="repoPath(owner, name, 'tree', c.sha)" :aria-label="t('Browse files at this commit')" :title="t('Browse files at this commit')"
                class="round-button"
              >
                <i class="i-mdiFileTreeOutline size-[18px]" />
              </a>
            </div>
          </div>
        </v-card>
      </section>
      <i18n-t v-if="data?.renamed" tag="p" keypath="Renamed here: before, it was {path}." class="text-body-medium text-medium-emphasis">
        <template #path>
          <nuxt-link :to="repoPath(owner, name, 'commits', data.renamed.sha, data.renamed.path)" class="font-code text-primary no-underline hover:underline break-all">{{ data.renamed.path }}</nuxt-link>
        </template>
      </i18n-t>
      <v-empty-state
        v-if="data && !data.commits.length" :icon="mdiMagnify" :headline="q || author ? t('No commits match') : t('No commits here')"
        :text="q ? t('The words are looked for in the messages, in any case.') : undefined"
      />
      <div v-if="page > 1 || data?.more" class="flex justify-center gap-2">
        <v-btn :disabled="page <= 1" :to="here({ page: page > 2 ? String(page - 1) : undefined })" :prepend-icon="mdiChevronLeft" variant="outlined" :text="t('Newer')" />
        <v-btn :disabled="!data?.more" :to="here({ page: String(page + 1) })" :append-icon="mdiChevronRight" variant="outlined" :text="t('Older')" />
      </div>
    </div>
  </div>
</template>
