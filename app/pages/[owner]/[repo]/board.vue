<script setup lang="ts">
import type { Repo } from '#shared/types/git'
import type { BoardColumn, IssueSummary } from '#shared/types/issues'
import { mdiAccountOutline, mdiArrowLeft, mdiArrowRight, mdiCheck, mdiDeleteOutline, mdiDotsVertical, mdiMagnify, mdiPencilOutline, mdiPlus } from '@mdi/js'

// The kanban board: drag issues between columns and up and down, and columns sideways by their header
// (useDragSort), or use the menus (phones, keyboards). The last column is "done": an issue put there is closed;
// taken out, reopened. It stays last, the last closed on top. Columns load in pages as they scroll.
const props = defineProps<{ repo: Repo }>()

const { owner, name } = props.repo
const api = `/api/repos/${owner}/${name}/board`
useHead({ title: () => `${t('Board')} · ${owner}/${name}` })
const user = useUser()
const route = useRoute()
const router = useRouter()

type Column = BoardColumn & { total: number }
// The filter (every word in the title, number, a label or person; "Mine") is the server's, as columns load in pages,
// and in the URL, so a filtered board can be linked.
const filter = ref(String(route.query.q ?? ''))
const mine = ref(route.query.mine === '1')
const typed = refDebounced(filter, 300)
const query = computed(() => ({ q: typed.value?.trim() || undefined, mine: mine.value ? '1' : undefined }))
watch(query, q => router.replace({ path: route.path, query: { ...route.query, ...q } }))

// Deep: moves and pages change it in place.
const { data, refresh } = await useLiveFetch<{ columns: Column[], issues: IssueSummary[], canWrite: boolean }>(api, { query, deep: true })
// Once per change of the cards, not on every render (a drag renders the board each time the gap moves).
const byColumn = computed(() => Map.groupBy(data.value?.issues ?? [], i => i.columnId))
const inColumn = (id: number) => byColumn.value.get(id) ?? []
const cardKey = (i: IssueSummary) => String(i.number)
const doneId = computed(() => data.value?.columns.at(-1)?.id)
const isDone = (col: BoardColumn) => col.id === doneId.value

/** A column's next page, when its end scrolls into view. */
const loading = ref<number>()
async function more(col: Column) {
  if (loading.value)
    return
  loading.value = col.id
  const page = await $fetch<{ total: number, issues: IssueSummary[] }>(api, { query: { ...query.value, column: col.id, offset: inColumn(col.id).length } })
    .catch(toast.error)
  loading.value = undefined
  if (!page || !data.value)
    return
  const have = new Set(data.value.issues.map(i => i.number))
  data.value.issues.push(...page.issues.filter(i => !have.has(i.number)))
  col.total = page.total
}

const cards = useDragSort({
  group: 'card',
  axis: 'y',
  onDrop: (key, to) => place(data.value!.issues.find(i => String(i.number) === key)!, Number(to.list), to.index),
})
// The dragged card's key, and each column's cards but that one: they change only as a drag starts and ends, so as the
// gap moves only its column renders (each column's cards rerun their slide measurements when it does).
const lifted = computed(() => cards.dragging.value?.key)
const rest = computed(() => Map.groupBy((data.value?.issues ?? []).filter(i => String(i.number) !== lifted.value), i => i.columnId))
const none: IssueSummary[] = []
/** A column's cards as shown: while one is dragged, it's where it would land ("done": on top). */
function shown(columnId: number) {
  const d = cards.dragging.value
  const list = rest.value.get(columnId) ?? none
  if (!d || Number(d.list) !== columnId)
    return list
  return list.toSpliced(columnId === doneId.value ? 0 : d.index, 0, data.value!.issues.find(i => String(i.number) === d.key)!)
}

/**
 * Puts an issue at an index among a column's other (shown) issues, half-way between its new neighbours so nothing
 * else moves; into "done", on top. Shown at once; the server's answer follows.
 */
async function place(issue: IssueSummary, columnId: number, index: number) {
  const done = columnId === doneId.value
  if (done && issue.columnId === columnId)
    return
  if (done)
    index = 0
  const rest = inColumn(columnId).filter(i => i.number !== issue.number)
  const prev = rest[index - 1]?.position
  const next = rest[index]?.position
  // ponytail: halving runs out of float precision after ~50 moves into the same gap; renumber the column if it does.
  // Dropped below the last loaded card, it may sort among the ones not loaded yet.
  const position = prev === undefined ? (next === undefined ? 0 : next - 1) : next === undefined ? prev + 1 : (prev + next) / 2
  const from = data.value!.columns.find(c => c.id === issue.columnId)
  const to = data.value!.columns.find(c => c.id === columnId)
  if (from && to && from !== to) {
    from.total--
    to.total++
  }
  Object.assign(issue, { columnId, position })
  // Before its new neighbour in the list, so every other card keeps its place.
  const list = data.value!.issues
  list.splice(list.indexOf(issue), 1)
  const before = rest[index]
  const after = rest[index - 1]
  list.splice(before ? list.indexOf(before) : after ? list.indexOf(after) + 1 : list.length, 0, issue)
  // Shown already; back as the server has it if that failed.
  await $fetch(`/api/repos/${owner}/${name}/issues/${issue.number}`, { method: 'PATCH', body: { columnId, position } })
    .catch(e => {
      toast.error(e)
      refresh()
    })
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

async function columns(body: object) {
  await $fetch(api, { method: 'POST', body }).catch(toast.error)
  await refresh()
}
async function deleteColumn(col: Column) {
  if (await confirmed({ title: t('Delete the column {name}?', { name: col.name }), text: t('Its issues stay, and go to the first column.'), action: t('Delete') }))
    await columns({ action: 'delete', id: col.id })
}
useRefreshOnReturn(() => !cards.dragging.value && !columnDrag.dragging.value && refresh())

// A new issue right in its column: a title and Enter, one after another.
const adding = ref<number>()
const newTitle = ref('')
const creating = ref(false)
async function addCard(columnId: number) {
  const title = newTitle.value.trim()
  if (!title || creating.value)
    return
  creating.value = true
  try {
    await $fetch(`/api/repos/${owner}/${name}/issues`, { method: 'POST', body: { title, columnId } })
    newTitle.value = ''
    await refresh()
    refreshNuxtData(repoKey(owner, name))
  }
  catch (e) {
    toast.error(e)
  }
  finally {
    creating.value = false
  }
}
const renaming = ref<number>()
const renameText = ref('')
const newColumn = ref('')
</script>

<template>
  <div class="flex flex-col">
    <div class="flex items-center gap-2 px-3 sm:px-4 pt-3">
      <v-text-field
        v-model="filter" :prepend-inner-icon="mdiMagnify" data-search :placeholder="t('Filter by title, label, person')" density="compact" hide-details clearable
        class="max-w-80"
      />
      <v-btn
        v-if="user" :prepend-icon="mdiAccountOutline" :variant="mine ? 'tonal' : 'text'" :color="mine ? 'primary' : undefined" :aria-pressed="mine"
        :text="t('Mine')" @click="mine = !mine"
      />
    </div>
    <div class="flex-1 min-h-0 overflow-x-auto snap-x snap-mandatory md:snap-none">
      <transition-group tag="div" name="column" data-drop="column" data-list="board" class="relative flex gap-3 p-3 sm:p-4 h-full">
        <section
          v-for="col in shownColumns" :key="col.id" :data-drag="isDone(col) ? undefined : 'column'" :data-key="col.id"
          class="board-column snap-start shrink-0 flex flex-col rounded-xl bg-surface-container-low"
          :class="{ 'board-gap': columnDrag.dragging.value?.key === String(col.id) }"
        >
          <header
            class="flex items-center gap-1 pl-3 pr-1 py-2" :class="{ 'cursor-grab': data?.canWrite && !isDone(col) }"
            @pointerdown="data?.canWrite && !isDone(col) && columnDrag.start($event, col.id)"
          >
            <v-text-field
              v-if="renaming === col.id" v-model="renameText" density="compact" hide-details autofocus
              @keyup.enter="renameText.trim() && columns({ action: 'rename', id: col.id, name: renameText }); renaming = undefined" @keyup.esc="renaming = undefined"
            />
            <template v-else>
              <span class="text-title-small truncate">{{ col.name }}</span>
              <span class="ml-1 px-2 rounded-full bg-surface-container-highest text-label-small">{{ col.total }}</span>
              <v-icon v-if="isDone(col)" :icon="mdiCheck" size="16" class="ml-1 text-medium-emphasis" :title="t('Issues here are closed')" />
            </template>
            <v-spacer />
            <template v-if="data?.canWrite">
              <v-btn
                v-if="!isDone(col)" :icon="mdiPlus" size="x-small" variant="text" :aria-label="t('New issue in {name}', { name: col.name })" :title="t('New issue in {name}', { name: col.name })"
                @click="adding = adding === col.id ? undefined : col.id"
              />
              <v-menu>
                <template #activator="{ props: menu }">
                  <v-btn v-bind="menu" :icon="mdiDotsVertical" size="x-small" variant="text" :aria-label="t('{name} options', { name: col.name })" />
                </template>
                <v-list density="compact">
                  <v-list-item :prepend-icon="mdiPencilOutline" :title="t('Rename')" @click="renaming = col.id; renameText = col.name" />
                  <template v-if="!isDone(col)">
                    <v-list-item v-if="shownColumns.indexOf(col) > 0" :prepend-icon="mdiArrowLeft" :title="t('Move left')" @click="moveColumn(col.id, shownColumns.indexOf(col) - 1)" />
                    <v-list-item v-if="shownColumns.indexOf(col) < shownColumns.length - 2" :prepend-icon="mdiArrowRight" :title="t('Move right')" @click="moveColumn(col.id, shownColumns.indexOf(col) + 1)" />
                  </template>
                  <v-list-item :prepend-icon="mdiDeleteOutline" :title="t('Delete column')" base-color="error" @click="deleteColumn(col)" />
                </v-list>
              </v-menu>
            </template>
          </header>
          <v-form v-if="adding === col.id" class="flex flex-col gap-2 px-2 pb-2" @submit.prevent="addCard(col.id)">
            <v-textarea
              v-model="newTitle" :placeholder="t('Title')" :aria-label="t('Title')" rows="2" auto-grow autofocus density="compact" hide-details maxlength="250"
              @keydown.enter.exact.prevent="addCard(col.id)" @keydown.esc="adding = undefined"
            />
            <div class="flex items-center gap-2">
              <v-btn type="submit" color="primary" size="small" :loading="creating" :disabled="!newTitle.trim()" :text="t('Add')" />
              <v-btn size="small" variant="text" :text="t('Close')" @click="adding = undefined" />
              <v-spacer />
              <v-btn size="small" variant="text" :to="{ path: repoPath(owner, name, 'issues', 'new'), query: { column: col.id, title: newTitle || undefined } }" :text="t('More …')" />
            </div>
          </v-form>
          <board-cards
            v-slot="{ items, style, end }" :items="() => shown(col.id)" :item-key="cardKey" :dragged="lifted"
            data-drop="card" :data-list="col.id" class="flex-1 min-h-16"
          >
            <transition-group tag="div" name="card" :css="false" class="relative flex flex-col gap-2 px-2" :style="style">
              <board-card
                v-for="i in items" :key="i.number" data-drag="card" :data-key="i.number" :issue="i" :can-write="!!data?.canWrite"
                :targets="shownColumns.filter(c => c.id !== col.id).map(c => ({ key: String(c.id), name: c.name }))"
                :class="{ 'board-gap': lifted === String(i.number) }"
                :sortable="!isDone(col)"
                @pointerdown="data?.canWrite && cards.start($event, i.number)" @up="moveBy(i, -1)" @down="moveBy(i, 1)" @to="(key: string) => place(i, Number(key), inColumn(Number(key)).length)"
              />
              <!-- In view, it loads the next page; keyed by the count, so a page that leaves it in view loads another. -->
              <v-btn
                v-if="end && inColumn(col.id).length < col.total" :key="`more-${inColumn(col.id).length}`" v-intersect="(seen: boolean) => seen && more(col)"
                variant="text" size="small" class="shrink-0" :loading="loading === col.id" :text="t('{count} more', { count: col.total - inColumn(col.id).length })" @click="more(col)"
              />
            </transition-group>
          </board-cards>
        </section>
        <v-form v-if="data?.canWrite" key="new" class="board-column shrink-0 flex gap-1 self-start snap-start" @submit.prevent="newColumn.trim() && columns({ action: 'add', name: newColumn }).then(() => newColumn = '')">
          <v-text-field v-model="newColumn" :placeholder="t('New column')" density="compact" hide-details />
          <v-btn type="submit" :icon="mdiPlus" variant="tonal" :disabled="!newColumn.trim()" :aria-label="t('Add column')" />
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
