<script setup lang="ts">
import type { IssueSummary } from '#shared/types/issues'
import { mdiAccountOutline, mdiCheck, mdiMagnify, mdiViewColumnOutline } from '@mdi/js'

const props = defineProps<{ org: string }>()

const { t } = useI18n({ useScope: 'local' })

// An organization's board: its repos' boards side by side, lined up by column name (/api/owners/<org>/board). Drag a
// card (or use its menu) to another column: that moves it on its own repo's board, into the column of that name. Only
// where you can write; a repo without that column says so. Filters, paging and "done" as on a repo's board.
type Card = IssueSummary & { column: string | null }
interface Column { name: string, done: boolean, total: number }
interface OrgBoardData {
  columns: Column[]
  /** path: in the organization (platform/api for a subgroup's). */
  repos: { owner: string, name: string, path: string, canWrite: boolean, columns: { id: number, name: string }[] }[]
  issues: Card[]
}
const user = useUser()
const route = useRoute()
const router = useRouter()
const api = `/api/owners/${encodeURIComponent(props.org)}/board`

// Filters: words (title, number, label, person, repo), yours, and which repos; in the URL.
const filter = ref(String(route.query.q ?? ''))
const mine = ref(route.query.mine === '1')
const only = ref(String(route.query.repos ?? '').split(',').filter(Boolean))
const typed = refDebounced(filter, 300)
const query = computed(() => ({ q: typed.value?.trim() || undefined, mine: mine.value ? '1' : undefined, repos: only.value.join(',') || undefined }))
watch(query, q => router.replace({ path: route.path, query: { ...route.query, ...q } }))

const { data, refresh } = await useFetch<OrgBoardData>(api, { query, deep: true })

const keyOf = (i: Card) => `${i.owner}/${i.repo}#${i.number}`
const repoOf = (i: Card) => data.value?.repos.find(r => r.owner === i.owner && r.name === i.repo)
const canMove = (i: Card) => !!repoOf(i)?.canWrite
// Once per change of the cards, not on every render.
const byColumn = computed(() => Map.groupBy(data.value?.issues ?? [], i => i.column))
const inColumn = (name: string) => byColumn.value.get(name) ?? []
const isDone = (name: string) => !!data.value?.columns.find(c => c.name === name)?.done

const loading = ref<string>()
async function more(col: Column) {
  if (loading.value)
    return
  loading.value = col.name
  const page = await $fetch<{ total: number, issues: Card[] }>(api, { query: { ...query.value, column: col.name, offset: inColumn(col.name).length } })
    .catch(toast.error)
  loading.value = undefined
  if (!page || !data.value)
    return
  const have = new Set(data.value.issues.map(keyOf))
  data.value.issues.push(...page.issues.filter(i => !have.has(keyOf(i))))
  col.total = page.total
}

const cards = useDragSort({
  group: 'org-card',
  axis: 'y',
  onDrop: (key, to) => place(data.value!.issues.find(i => keyOf(i) === key)!, to.list, to.index),
})
// As on a repo's board: these change only as a drag starts and ends, so as the gap moves only its column renders.
const lifted = computed(() => cards.dragging.value?.key)
const rest = computed(() => Map.groupBy((data.value?.issues ?? []).filter(i => keyOf(i) !== lifted.value), i => i.column))
const none: Card[] = []
function shown(name: string) {
  const d = cards.dragging.value
  const list = rest.value.get(name) ?? none
  if (!d || d.list !== name)
    return list
  return list.toSpliced(isDone(name) ? 0 : d.index, 0, data.value!.issues.find(i => keyOf(i) === d.key)!)
}

/** Into a column (by name) at an index among its shown cards, on the card's own repo's board; into "done", on top. */
async function place(issue: Card, name: string, index: number) {
  const column = repoOf(issue)?.columns.find(c => c.name === name)
  if (!column) {
    toast.error(t('{repo} has no “{name}” column', { repo: issue.repo, name }))
    return
  }
  const done = isDone(name)
  if (done && issue.column === name)
    return
  if (done)
    index = 0
  const rest = inColumn(name).filter(i => i !== issue)
  const prev = rest[index - 1]?.position
  const next = rest[index]?.position
  const position = prev === undefined ? (next === undefined ? 0 : next - 1) : next === undefined ? prev + 1 : (prev + next) / 2
  const from = data.value!.columns.find(c => c.name === issue.column)
  const to = data.value!.columns.find(c => c.name === name)
  if (from && to && from !== to) {
    from.total--
    to.total++
  }
  Object.assign(issue, { column: name, columnId: column.id, position })
  const list = data.value!.issues
  list.splice(list.indexOf(issue), 1)
  const before = rest[index]
  const after = rest[index - 1]
  list.splice(before ? list.indexOf(before) : after ? list.indexOf(after) + 1 : list.length, 0, issue)
  await $fetch(`/api/repos/${issue.owner}/${issue.repo}/issues/${issue.number}`, { method: 'PATCH', body: { columnId: column.id, position } })
    .catch(e => {
      toast.error(e)
      refresh()
    })
}
function moveBy(issue: Card, step: -1 | 1) {
  const list = inColumn(issue.column!)
  const index = list.indexOf(issue) + step
  if (index >= 0 && index < list.length)
    place(issue, issue.column!, index)
}
</script>

<template>
  <div class="flex flex-col gap-3">
    <div class="flex flex-wrap items-center gap-2">
      <v-text-field
        v-model="filter" :prepend-inner-icon="mdiMagnify" :placeholder="t('Filter by title, label, person, repo')" density="compact" hide-details clearable
        class="min-w-56 max-w-80"
      />
      <v-btn
        v-if="user" :prepend-icon="mdiAccountOutline" :variant="mine ? 'tonal' : 'text'" :color="mine ? 'primary' : undefined" :aria-pressed="mine"
        :text="t('Mine')" @click="mine = !mine"
      />
      <v-chip-group v-if="(data?.repos.length ?? 0) > 1" v-model="only" multiple selected-class="text-primary" class="py-0">
        <v-chip v-for="r in data!.repos" :key="r.path" :value="r.path" :text="r.path" filter variant="outlined" size="small" />
      </v-chip-group>
    </div>
    <div v-if="data?.columns.length" class="overflow-x-auto snap-x snap-mandatory md:snap-none -mx-4 sm:-mx-6 lg:-mx-8 px-4 sm:px-6 lg:px-8">
      <div class="flex gap-3 pb-2">
        <section
          v-for="col in data.columns" :key="col.name"
          class="org-column snap-start shrink-0 flex flex-col rounded-xl bg-surface-container-low"
        >
          <header class="flex items-center gap-1 px-3 py-2">
            <span class="text-title-small truncate">{{ col.name }}</span>
            <span class="ml-1 px-2 rounded-full bg-surface-container-highest text-label-small">{{ col.total }}</span>
            <v-icon v-if="col.done" :icon="mdiCheck" size="16" class="ml-1 text-medium-emphasis" :title="t('Issues here are closed')" />
          </header>
          <board-cards
            v-slot="{ items, style, end }" :items="() => shown(col.name)" :item-key="keyOf" :dragged="lifted"
            data-drop="org-card" :data-list="col.name" class="flex-1 min-h-16"
          >
            <transition-group tag="div" name="card" :css="false" class="relative flex flex-col gap-2 px-2" :style="style">
              <board-card
                v-for="i in items" :key="keyOf(i)" data-drag="org-card" :data-key="keyOf(i)" :issue="i" :can-write="canMove(i)" show-repo
                :targets="data.columns.filter(c => c.name !== col.name && repoOf(i)?.columns.some(x => x.name === c.name)).map(c => ({ key: c.name, name: c.name }))"
                :class="{ 'board-gap': lifted === keyOf(i) }"
                :sortable="!col.done"
                @pointerdown="canMove(i) && cards.start($event, keyOf(i))" @up="moveBy(i, -1)" @down="moveBy(i, 1)" @to="(name: string) => place(i, name, inColumn(name).length)"
              />
              <v-btn
                v-if="end && inColumn(col.name).length < col.total" :key="`more-${inColumn(col.name).length}`" v-intersect="(seen: boolean) => seen && more(col)"
                variant="text" size="small" class="shrink-0" :loading="loading === col.name" :text="t('{count} more', { count: col.total - inColumn(col.name).length })" @click="more(col)"
              />
            </transition-group>
          </board-cards>
        </section>
      </div>
    </div>
    <v-empty-state v-else :icon="mdiViewColumnOutline" :headline="t('No boards yet')" :text="t('Its repositories\' boards show here together, column by column.')" />
  </div>
</template>

<style scoped>
.org-column {
  width: 19rem;
  max-height: calc(100dvh - 18rem);
}
@media (max-width: 599px) {
  .org-column {
    width: 85vw;
  }
}
</style>

<i18n lang="json">
{
  "en": {
    "Filter by title, label, person, repo": "Filter by title, label, person, repo",
    "Issues here are closed": "Issues here are closed",
    "Its repositories' boards show here together, column by column.": "Its repositories' boards show here together, column by column.",
    "Mine": "Mine",
    "No boards yet": "No boards yet",
    "{count} more": "{count} more",
    "{repo} has no “{name}” column": "{repo} has no “{name}” column"
  },
  "sl": {
    "Filter by title, label, person, repo": "Filtriraj po naslovu, oznaki, osebi, repozitoriju",
    "Issues here are closed": "Zadeve tukaj so zaprte",
    "Its repositories' boards show here together, column by column.": "Table njenih repozitorijev so prikazane tukaj skupaj, stolpec za stolpcem.",
    "Mine": "Moje",
    "No boards yet": "Še ni tabel",
    "{count} more": "Še {count}",
    "{repo} has no “{name}” column": "{repo} nima stolpca »{name}«"
  }
}
</i18n>
