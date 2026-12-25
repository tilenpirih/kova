<script setup lang="ts">
import type { Repo } from '#shared/types/git'
import type { IssueSummary, Label, Milestone } from '#shared/types/issues'
import { mdiCheckboxMultipleMarkedOutline, mdiCheckCircleOutline, mdiFlagOutline, mdiMagnify, mdiSourcePull, mdiTagOutline } from '@mdi/js'

// A repo's issues, or its pull requests, with their filters. These live in the URL, so a filtered list can be linked
// and survives a reload; labels are there by name (?label=bug), which reads better than an id.
const props = defineProps<{ repo: Repo, kind: 'issues' | 'pulls' }>()

const { owner, name } = props.repo
const api = `/api/repos/${encodeURIComponent(owner)}/${name}`
const route = useRoute()
const router = useRouter()

const one = (key: string) => route.query[key] ? String(route.query[key]) : undefined
const filter = computed(() => ({ state: one('state') ?? 'open', labels: one('label'), milestone: one('milestone'), assignee: one('assignee'), author: one('author'), q: one('q'), sort: one('sort'), page: one('page') }))
// Another filter starts again at the first page.
const setFilter = (change: Record<string, string | undefined>) => router.replace({ query: { ...route.query, page: undefined, ...change } })

interface List { counts: { open: number, closed: number }, pages: number, issues?: IssueSummary[], pulls?: IssueSummary[], pinned?: IssueSummary[] }
const [{ data, refresh }, { data: labels, refresh: refreshLabels }, { data: milestones }] = await Promise.all([
  useFetch<List>(`${api}/${props.kind}`, { query: filter }),
  useFetch<(Label & { issues: number, removeOnClose: boolean })[]>(`${api}/labels`, { default: () => [] }),
  useFetch<Milestone[]>(`${api}/milestones`, { query: { state: 'all' }, default: () => [] }),
])
const rows = computed(() => data.value?.issues ?? data.value?.pulls ?? [])
useRefreshOnReturn(refresh)

// Changing many at once: a checkbox on each while `picking`.
const canWrite = props.repo.access !== 'read'
const picking = ref(false)
const picked = ref<number[]>([])
watch(picking, () => picked.value = [])
// What's no longer in the list (closed, another page) isn't changed unseen.
watch(rows, now => picked.value = picked.value.filter(n => now.some(i => i.number === n)))
const pick = (n: number) => picked.value = picked.value.includes(n) ? picked.value.filter(x => x !== n) : [...picked.value, n]

// Only once someone opens the menu.
const { data: people, execute: loadPeople, status } = useFetch<{ authors: string[], assignees: string[] }>(`${api}/issues/people`, { immediate: false, default: () => ({ authors: [], assignees: [] }) })
const wantPeople = () => status.value === 'idle' && loadPeople()

const search = useQuerySearch()

const filtered = computed(() => ['label', 'milestone', 'assignee', 'author', 'q'].some(k => route.query[k]))
const clear = () => setFilter({ label: undefined, milestone: undefined, assignee: undefined, author: undefined, q: undefined })
const list = (value?: string) => value ? value.split(',') : []
const person = (names: string[]) => names.map(n => ({ value: n, title: n }))
const SORTS = [
  { value: 'newest', title: t('Newest') },
  { value: 'oldest', title: t('Oldest') },
  { value: 'updated', title: t('Recently updated') },
  { value: 'comments', title: t('Most comments') },
  ...(props.kind === 'issues' ? [{ value: 'due', title: t('Due first') }] : []),
]
const labelDialog = ref(false)
async function labelsChanged() {
  await Promise.all([refreshLabels(), refresh()])
}
const empty = computed(() => {
  const open = filter.value.state === 'open'
  if (props.kind === 'issues')
    return filtered.value ? (open ? t('No open issues match') : t('No closed issues match')) : open ? t('No open issues') : t('No closed issues')
  return filtered.value ? (open ? t('No open pull requests match') : t('No closed pull requests match')) : open ? t('No open pull requests') : t('No closed pull requests')
})
</script>

<template>
  <div class="page-container py-6 flex flex-col gap-3">
    <div class="flex flex-wrap items-center gap-2">
      <v-text-field
        v-model="search" :prepend-inner-icon="mdiMagnify" data-search :placeholder="kind === 'issues' ? t('Search issues') : t('Search pull requests')"
        :aria-label="kind === 'issues' ? t('Search issues') : t('Search pull requests')" density="compact" hide-details clearable class="w-full sm:w-auto sm:basis-56 sm:max-w-120"
      />
      <!-- Together, at the end of the row or as one under it. -->
      <div class="flex items-center gap-2 ml-auto">
        <v-btn :to="repoPath(owner, name, 'milestones')" :prepend-icon="mdiFlagOutline" variant="outlined" class="icon-on-phone" :text="t('Milestones')" :aria-label="t('Milestones')" />
        <v-btn v-if="repo.access !== 'read'" :prepend-icon="mdiTagOutline" variant="outlined" class="icon-on-phone" :text="t('Labels')" :aria-label="t('Labels')" @click="labelDialog = true" />
        <slot name="actions" />
      </div>
    </div>

    <div v-if="data?.pinned?.length && !picking" class="grid gap-3 md:grid-flow-col md:auto-cols-fr" :aria-label="t('Pinned')" role="group" @click="followLink">
      <v-card v-for="i in data.pinned" :key="i.number" variant="outlined" class="border-outline-variant">
        <issue-row :issue="i" pinned />
      </v-card>
    </div>

    <v-card variant="outlined" class="border-outline-variant">
      <issue-bulk-bar
        v-if="picking" v-model="picked" :api="api" :kind="kind" :shown="rows" :labels="labels" :milestones="milestones.filter(m => !m.closedAt)"
        @changed="refresh()" @close="picking = false"
      />
      <list-states v-else :counts="data?.counts" :state="filter.state" :kind="kind">
        <template v-if="canWrite && rows.length" #start>
          <v-btn :icon="mdiCheckboxMultipleMarkedOutline" variant="text" size="small" class="text-medium-emphasis" :aria-label="t('Change several at once')" :title="t('Change several at once')" @click="picking = true" />
        </template>
        <filter-menu :label="t('Author')" people :options="person(people.authors)" :model-value="list(filter.author)" @open="wantPeople" @update:model-value="v => setFilter({ author: v[0] })" />
        <filter-menu
          v-if="labels.length" :label="t('Label')" multiple :none="t('No label')" :options="labels.map(l => ({ value: l.name, title: l.name, color: l.color }))"
          :model-value="list(filter.labels)" @update:model-value="v => setFilter({ label: v.join(',') || undefined })"
        />
        <filter-menu
          v-if="milestones.length" :label="t('Milestone')" :none="t('No milestone')" :options="milestones.map(m => ({ value: String(m.id), title: m.title }))"
          :model-value="list(filter.milestone)" @update:model-value="v => setFilter({ milestone: v[0] })"
        />
        <filter-menu
          :label="t('Assignee')" people :none="t('No one')" :options="person(people.assignees)" :model-value="list(filter.assignee)" @open="wantPeople"
          @update:model-value="v => setFilter({ assignee: v[0] })"
        />
        <filter-menu :label="t('Sort')" :options="SORTS" :model-value="list(filter.sort)" @update:model-value="v => setFilter({ sort: v[0] === 'newest' ? undefined : v[0] })" />
      </list-states>
      <div v-if="rows.length" @click="followLink">
        <div v-for="i in rows" :key="i.number" class="flex items-stretch hairline-b" :class="{ 'bg-primary/8': picked.includes(i.number) }">
          <v-checkbox-btn
            v-if="picking" :model-value="picked.includes(i.number)" density="compact" class="flex-none pl-2" :aria-label="t('Pick #{number}', { number: i.number })"
            @update:model-value="pick(i.number)"
          />
          <issue-row :issue="i" class="flex-1 min-w-0" />
        </div>
      </div>
      <v-empty-state v-else-if="data" :icon="filtered ? mdiMagnify : kind === 'pulls' ? mdiSourcePull : mdiCheckCircleOutline" :headline="empty">
        <template #text>
          <slot v-if="!filtered && filter.state === 'open'" name="empty" />
        </template>
        <template v-if="filtered" #actions>
          <v-btn variant="outlined" :text="t('Clear filters')" @click="clear" />
        </template>
      </v-empty-state>
    </v-card>
    <list-pages v-if="data" :pages="data.pages" />
    <labels-dialog v-model="labelDialog" :owner="owner" :name="name" :labels="labels" @changed="labelsChanged" />
  </div>
</template>
