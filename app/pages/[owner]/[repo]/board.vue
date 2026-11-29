<script setup lang="ts">
import type { Repo } from '#shared/types/git'
import type { BoardColumn, IssueSummary } from '#shared/types/issues'
import { mdiAccountOutline, mdiArrowLeft, mdiArrowRight, mdiCheck, mdiDeleteOutline, mdiDotsVertical, mdiMagnify, mdiPencilOutline, mdiPlus } from '@mdi/js'

// The kanban board: drag issues between columns and up and down, and columns sideways by their header
// (useDragSort), or use the menus (phones, keyboards). The last column is "done": an issue put there is closed;
// taken out, reopened. It stays last.
const props = defineProps<{ repo: Repo }>()
const { owner, name } = props.repo
const api = `/api/repos/${owner}/${name}/board`
useHead({ title: () => `Board · ${owner}/${name}` })
const user = useUser()

const { data, refresh } = await useFetch<{ columns: BoardColumn[], issues: IssueSummary[], canWrite: boolean }>(api)

// Filter: every typed word must match the title, number, a label or an assignee.
const filter = ref('')
const mine = ref(false)
const words = computed(() => filter.value.toLowerCase().split(/\s+/).filter(Boolean))
function matches(i: IssueSummary) {
  if (mine.value && !i.assignees.includes(user.value?.name ?? ''))
    return false
  const text = [i.title, `#${i.number}`, ...i.labels.map(l => l.name), ...i.assignees].join(' ').toLowerCase()
  return words.value.every(w => text.includes(w))
}
const inColumn = (id: number) => (data.value?.issues ?? []).filter(i => i.columnId === id && matches(i))

const cards = useDragSort({
  group: 'card',
  axis: 'y',
  onDrop: (key, to) => place(data.value!.issues.find(i => String(i.number) === key)!, Number(to.list), to.index),
})
/** A column's cards as shown: while one is dragged, it's where it would land. */
function shown(columnId: number) {
  const d = cards.dragging.value
  const list = inColumn(columnId).filter(i => String(i.number) !== d?.key)
  if (d && Number(d.list) === columnId)
    list.splice(d.index, 0, data.value!.issues.find(i => String(i.number) === d.key)!)
  return list
}

/**
 * Puts an issue at an index among a column's other (shown) issues, half-way between its new neighbours so nothing
 * else moves. Shown at once; the server's answer follows.
 */
async function place(issue: IssueSummary, columnId: number, index: number) {
  const rest = inColumn(columnId).filter(i => i.number !== issue.number)
  const prev = rest[index - 1]?.position
  const next = rest[index]?.position
  // ponytail: halving runs out of float precision after ~50 moves into the same gap; renumber the column if it does.
  const position = prev === undefined ? (next === undefined ? 0 : next - 1) : next === undefined ? prev + 1 : (prev + next) / 2
  Object.assign(issue, { columnId, position })
  data.value!.issues.sort((a, b) => a.position - b.position)
  await $fetch(`/api/repos/${owner}/${name}/issues/${issue.number}`, { method: 'PATCH', body: { columnId, position } }).catch(toast.error)
  await refresh()
}
function moveBy(issue: IssueSummary, step: -1 | 1) {
  const list = inColumn(issue.columnId!)
  const index = list.indexOf(issue) + step
  if (index >= 0 && index < list.length)
    place(issue, issue.columnId!, index)
}

const columnDrag = useDragSort({ group: 'column', axis: 'x', onDrop: (key, to) => moveColumn(Number(key), to.index) })
/** The columns as shown: "done" last, and a dragged one where it would land. */
const shownColumns = computed(() => {
  const all = data.value?.columns ?? []
  const d = columnDrag.dragging.value
  const movable = all.slice(0, -1).filter(c => String(c.id) !== d?.key)
  if (d)
    movable.splice(d.index, 0, all.find(c => String(c.id) === d.key)!)
  return [...movable, ...all.slice(-1)]
})
function moveColumn(id: number, position: number) {
  const all = data.value!.columns
  const rest = all.filter(c => c.id !== id)
  rest.splice(position, 0, all.find(c => c.id === id)!)
  data.value!.columns = rest
  columns({ action: 'move', id, position })
}
const isDone = (col: BoardColumn) => col.id === data.value?.columns.at(-1)?.id

async function columns(body: object) {
  await $fetch(api, { method: 'POST', body }).catch(toast.error)
  await refresh()
}
const renaming = ref<number>()
const renameText = ref('')
const newColumn = ref('')
</script>

<template>
  <div class="flex flex-col">
    <div class="flex items-center gap-2 px-3 sm:px-4 pt-3">
      <v-text-field
        v-model="filter" :prepend-inner-icon="mdiMagnify" placeholder="Filter by title, label, person" density="compact" hide-details clearable
        class="max-w-80"
      />
      <v-btn
        v-if="user" :prepend-icon="mdiAccountOutline" :variant="mine ? 'tonal' : 'text'" :color="mine ? 'primary' : undefined" :aria-pressed="mine"
        text="Mine" @click="mine = !mine"
      />
    </div>
    <div class="flex-1 min-h-0 overflow-x-auto snap-x snap-mandatory md:snap-none">
      <transition-group tag="div" name="column" data-drop="column" data-list="board" class="relative flex gap-3 p-3 sm:p-4 h-full">
        <section
          v-for="col in shownColumns" :key="col.id" :data-drag="isDone(col) ? undefined : 'column'" :data-key="col.id"
          data-drop="card" :data-list="col.id"
          class="board-column snap-start shrink-0 flex flex-col rounded-xl bg-surface-container-low"
          :class="{ 'board-gap': columnDrag.dragging.value?.key === String(col.id) }"
        >
          <header
            class="flex items-center gap-1 pl-3 pr-1 py-2" :class="{ 'cursor-grab': data?.canWrite && !isDone(col) }"
            @pointerdown="data?.canWrite && !isDone(col) && columnDrag.start($event, col.id)"
          >
            <v-text-field
              v-if="renaming === col.id" v-model="renameText" density="compact" hide-details autofocus
              @keyup.enter="columns({ action: 'rename', id: col.id, name: renameText }); renaming = undefined" @keyup.esc="renaming = undefined"
            />
            <template v-else>
              <span class="text-title-small truncate">{{ col.name }}</span>
              <span class="ml-1 px-2 rounded-full bg-surface-container-highest text-label-small">{{ shown(col.id).length }}</span>
              <v-icon v-if="isDone(col)" :icon="mdiCheck" size="16" class="ml-1 text-medium-emphasis" title="Issues here are closed" />
            </template>
            <v-spacer />
            <template v-if="data?.canWrite">
              <v-btn :to="{ path: repoPath(owner, name, 'issues', 'new'), query: { column: col.id } }" :icon="mdiPlus" size="x-small" variant="text" :aria-label="`New issue in ${col.name}`" />
              <v-menu>
                <template #activator="{ props: menu }">
                  <v-btn v-bind="menu" :icon="mdiDotsVertical" size="x-small" variant="text" :aria-label="`${col.name} options`" />
                </template>
                <v-list density="compact">
                  <v-list-item :prepend-icon="mdiPencilOutline" title="Rename" @click="renaming = col.id; renameText = col.name" />
                  <template v-if="!isDone(col)">
                    <v-list-item v-if="shownColumns.indexOf(col) > 0" :prepend-icon="mdiArrowLeft" title="Move left" @click="moveColumn(col.id, shownColumns.indexOf(col) - 1)" />
                    <v-list-item v-if="shownColumns.indexOf(col) < shownColumns.length - 2" :prepend-icon="mdiArrowRight" title="Move right" @click="moveColumn(col.id, shownColumns.indexOf(col) + 1)" />
                  </template>
                  <v-list-item :prepend-icon="mdiDeleteOutline" title="Delete column" base-color="error" @click="columns({ action: 'delete', id: col.id })" />
                </v-list>
              </v-menu>
            </template>
          </header>
          <transition-group tag="div" name="card" class="relative flex-1 flex flex-col gap-2 px-2 pb-2 overflow-y-auto min-h-16">
            <board-card
              v-for="i in shown(col.id)" :key="i.number" data-drag="card" :data-key="i.number" :issue="i" :can-write="!!data?.canWrite"
              :targets="shownColumns.filter(c => c.id !== col.id).map(c => ({ key: String(c.id), name: c.name }))"
              :class="{ 'board-gap': cards.dragging.value?.key === String(i.number) }"
              @pointerdown="data?.canWrite && cards.start($event, i.number)"
              @up="moveBy(i, -1)" @down="moveBy(i, 1)" @to="(key: string) => place(i, Number(key), inColumn(Number(key)).length)"
            />
          </transition-group>
        </section>
        <v-form v-if="data?.canWrite" key="new" class="board-column shrink-0 flex gap-1 self-start snap-start" @submit.prevent="columns({ action: 'add', name: newColumn }); newColumn = ''">
          <v-text-field v-model="newColumn" placeholder="New column" density="compact" hide-details />
          <v-btn type="submit" :icon="mdiPlus" variant="tonal" :disabled="!newColumn" aria-label="Add column" />
        </v-form>
      </transition-group>
    </div>
  </div>
</template>

<style scoped>
.board-column {
  width: 19rem;
}
/* Phones: one column at a time, the next peeking in. */
@media (max-width: 599px) {
  .board-column {
    width: 85vw;
  }
}
</style>
