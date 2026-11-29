<script setup lang="ts">
import type { IssueSummary } from '#shared/types/issues'
import { mdiAccountOutline, mdiCheck, mdiMagnify, mdiViewColumnOutline } from '@mdi/js'

// An organization's board: its repos' boards side by side, lined up by column name (/api/owners/<org>/board). Drag a
// card (or use its menu) to another column: that moves it on its own repo's board, into the column of that name. Only
// where you can write; a repo without that column says so.
type Card = IssueSummary & { column: string | null }
interface OrgBoardData {
  columns: { name: string, done: boolean }[]
  repos: { owner: string, name: string, canWrite: boolean, columns: { id: number, name: string }[] }[]
  issues: Card[]
}
const props = defineProps<{ org: string }>()
const user = useUser()
const { data, refresh } = await useFetch<OrgBoardData>(`/api/owners/${props.org}/board`)

const keyOf = (i: Card) => `${i.repo}#${i.number}`
const repoOf = (i: Card) => data.value?.repos.find(r => r.owner === i.owner && r.name === i.repo)
const canMove = (i: Card) => !!repoOf(i)?.canWrite

// Filters: words (title, number, label, person), yours, and which repos.
const filter = ref('')
const mine = ref(false)
const only = ref<string[]>([])
const words = computed(() => filter.value.toLowerCase().split(/\s+/).filter(Boolean))
function matches(i: Card) {
  if (mine.value && !i.assignees.includes(user.value?.name ?? ''))
    return false
  if (only.value.length && !only.value.includes(i.repo))
    return false
  const text = [i.title, `#${i.number}`, i.repo, ...i.labels.map(l => l.name), ...i.assignees].join(' ').toLowerCase()
  return words.value.every(w => text.includes(w))
}
const inColumn = (name: string) => (data.value?.issues ?? []).filter(i => i.column === name && matches(i))

const cards = useDragSort({
  group: 'org-card',
  axis: 'y',
  onDrop: (key, to) => place(data.value!.issues.find(i => keyOf(i) === key)!, to.list, to.index),
})
function shown(name: string) {
  const d = cards.dragging.value
  const list = inColumn(name).filter(i => keyOf(i) !== d?.key)
  if (d && d.list === name)
    list.splice(d.index, 0, data.value!.issues.find(i => keyOf(i) === d.key)!)
  return list
}

/** Into a column (by name) at an index among its shown cards, on the card's own repo's board. */
async function place(issue: Card, name: string, index: number) {
  const column = repoOf(issue)?.columns.find(c => c.name === name)
  if (!column) {
    toast.error(`${issue.repo} has no “${name}” column`)
    return
  }
  const rest = inColumn(name).filter(i => i !== issue)
  const prev = rest[index - 1]?.position
  const next = rest[index]?.position
  const position = prev === undefined ? (next === undefined ? 0 : next - 1) : next === undefined ? prev + 1 : (prev + next) / 2
  Object.assign(issue, { column: name, columnId: column.id, position })
  data.value!.issues.sort((a, b) => a.position - b.position)
  await $fetch(`/api/repos/${issue.owner}/${issue.repo}/issues/${issue.number}`, { method: 'PATCH', body: { columnId: column.id, position } }).catch(toast.error)
  await refresh()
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
        v-model="filter" :prepend-inner-icon="mdiMagnify" placeholder="Filter by title, label, person, repo" density="compact" hide-details clearable
        class="min-w-56 max-w-80"
      />
      <v-btn
        v-if="user" :prepend-icon="mdiAccountOutline" :variant="mine ? 'tonal' : 'text'" :color="mine ? 'primary' : undefined" :aria-pressed="mine"
        text="Mine" @click="mine = !mine"
      />
      <v-chip-group v-if="(data?.repos.length ?? 0) > 1" v-model="only" multiple selected-class="text-primary" class="py-0">
        <v-chip v-for="r in data!.repos" :key="r.name" :value="r.name" :text="r.name" filter variant="outlined" size="small" />
      </v-chip-group>
    </div>
    <div v-if="data?.columns.length" class="overflow-x-auto snap-x snap-mandatory md:snap-none -mx-4 sm:-mx-6 lg:-mx-8 px-4 sm:px-6 lg:px-8">
      <div class="flex gap-3 pb-2">
        <section
          v-for="col in data.columns" :key="col.name" data-drop="org-card" :data-list="col.name"
          class="org-column snap-start shrink-0 flex flex-col rounded-xl bg-surface-container-low"
        >
          <header class="flex items-center gap-1 px-3 py-2">
            <span class="text-title-small truncate">{{ col.name }}</span>
            <span class="ml-1 px-2 rounded-full bg-surface-container-highest text-label-small">{{ shown(col.name).length }}</span>
            <v-icon v-if="col.done" :icon="mdiCheck" size="16" class="ml-1 text-medium-emphasis" title="Issues here are closed" />
          </header>
          <transition-group tag="div" name="card" class="relative flex-1 flex flex-col gap-2 px-2 pb-2 min-h-16">
            <board-card
              v-for="i in shown(col.name)" :key="keyOf(i)" data-drag="org-card" :data-key="keyOf(i)" :issue="i" :can-write="canMove(i)" show-repo
              :targets="data.columns.filter(c => c.name !== col.name && repoOf(i)?.columns.some(x => x.name === c.name)).map(c => ({ key: c.name, name: c.name }))"
              :class="{ 'board-gap': cards.dragging.value?.key === keyOf(i) }"
              @pointerdown="canMove(i) && cards.start($event, keyOf(i))"
              @up="moveBy(i, -1)" @down="moveBy(i, 1)" @to="(name: string) => place(i, name, inColumn(name).length)"
            />
          </transition-group>
        </section>
      </div>
    </div>
    <v-empty-state v-else :icon="mdiViewColumnOutline" headline="No boards yet" text="Its repositories' boards show here together, column by column." />
  </div>
</template>

<style scoped>
.org-column {
  width: 19rem;
  max-height: calc(100dvh - 18rem);
}
.org-column > div {
  overflow-y: auto;
}
@media (max-width: 599px) {
  .org-column {
    width: 85vw;
  }
}
</style>
