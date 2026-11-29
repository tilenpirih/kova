<script setup lang="ts">
import type { Repo } from '#shared/types/git'
import type { BoardColumn, IssueSummary } from '#shared/types/issues'
import { mdiArrowDown, mdiArrowRight, mdiArrowUp, mdiCheck, mdiDeleteOutline, mdiDotsVertical, mdiPencilOutline, mdiPlus, mdiTimerOutline } from '@mdi/js'

// The kanban board: drag issues between columns and up and down, or use a card's menu (phones, keyboards). Moves
// animate (Vue's TransitionGroup). The last column is "done": an issue put there is closed; taken out, reopened.
const props = defineProps<{ repo: Repo }>()
const { owner, name } = props.repo
const api = `/api/repos/${owner}/${name}/board`
useHead({ title: () => `Board · ${owner}/${name}` })

const { data, refresh } = await useFetch<{ columns: BoardColumn[], issues: IssueSummary[], canWrite: boolean }>(api)
const error = ref('')
const inColumn = (id: number) => (data.value?.issues ?? []).filter(i => i.columnId === id)

/** Puts an issue into a column, before another one (or last), half-way between its new neighbours so nothing else moves. */
async function place(issue: IssueSummary, columnId: number, beforeNumber?: number) {
  if (!data.value?.canWrite)
    return
  const rest = inColumn(columnId).filter(i => i.number !== issue.number)
  const index = beforeNumber === undefined ? rest.length : Math.max(0, rest.findIndex(i => i.number === beforeNumber))
  const prev = rest[index - 1]?.position
  const next = rest[index]?.position
  const position = prev === undefined ? (next === undefined ? 0 : next - 1) : next === undefined ? prev + 1 : (prev + next) / 2
  if (issue.columnId === columnId && issue.position === position)
    return
  // Shown at once (and animated); the server's answer follows.
  Object.assign(issue, { columnId, position })
  data.value.issues.sort((a, b) => a.position - b.position)
  try {
    await $fetch(`/api/repos/${owner}/${name}/issues/${issue.number}`, { method: 'PATCH', body: { columnId, position } })
  }
  catch (e) {
    error.value = errorMessage(e)
  }
  await refresh()
}
function moveBy(issue: IssueSummary, step: -1 | 1) {
  const list = inColumn(issue.columnId!)
  const index = list.findIndex(i => i.number === issue.number)
  // Up: before the one above. Down: before the one two below (or last).
  const before = step === -1 ? list[index - 1] : list[index + 2]
  if (step === -1 && !before)
    return
  place(issue, issue.columnId!, before?.number)
}

// Dragging: the issue's number while it moves, and where it would land.
const dragged = ref<number>()
const over = ref<{ column: number, before?: number }>()
function drop(columnId: number, beforeNumber?: number) {
  const issue = data.value?.issues.find(i => i.number === dragged.value)
  dragged.value = over.value = undefined
  if (issue && issue.number !== beforeNumber)
    place(issue, columnId, beforeNumber)
}

async function columns(body: object) {
  try {
    await $fetch(api, { method: 'POST', body })
    await refresh()
  }
  catch (e) {
    error.value = errorMessage(e)
  }
}
const renaming = ref<number>()
const renameText = ref('')
const newColumn = ref('')
</script>

<template>
  <div class="flex flex-col">
    <v-snackbar :model-value="!!error" color="error" timeout="4000" @update:model-value="error = ''">
      {{ error }}
    </v-snackbar>
    <div class="flex-1 min-h-0 overflow-x-auto snap-x snap-mandatory md:snap-none">
      <div class="flex gap-3 p-3 sm:p-4 h-full">
        <section
          v-for="(col, ci) in data?.columns" :key="col.id"
          class="board-column snap-start shrink-0 flex flex-col rounded-xl bg-surface-container-low"
          :class="{ 'outline outline-2 outline-primary': over?.column === col.id && over.before === undefined }"
          @dragover.prevent="over = { column: col.id }" @drop.prevent="drop(col.id)"
        >
          <header class="flex items-center gap-1 pl-3 pr-1 py-2">
            <v-text-field
              v-if="renaming === col.id" v-model="renameText" density="compact" hide-details autofocus
              @keyup.enter="columns({ action: 'rename', id: col.id, name: renameText }); renaming = undefined" @keyup.esc="renaming = undefined"
            />
            <template v-else>
              <span class="text-title-small truncate">{{ col.name }}</span>
              <v-chip size="x-small" class="ml-1" :text="String(inColumn(col.id).length)" />
              <v-icon v-if="ci === data!.columns.length - 1" :icon="mdiCheck" size="16" class="ml-1 text-medium-emphasis" title="Issues here are closed" />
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
                  <v-list-item :prepend-icon="mdiDeleteOutline" title="Delete column" base-color="error" @click="columns({ action: 'delete', id: col.id })" />
                </v-list>
              </v-menu>
            </template>
          </header>
          <transition-group tag="div" name="card" class="relative flex-1 flex flex-col gap-2 px-2 pb-2 overflow-y-auto min-h-16">
            <div
              v-for="i in inColumn(col.id)" :key="i.number" :draggable="data?.canWrite"
              class="board-card rounded-lg bg-surface" :class="{ 'opacity-40': dragged === i.number, 'drop-before': over?.before === i.number }"
              @dragstart="dragged = i.number" @dragend="dragged = over = undefined"
              @dragover.prevent.stop="over = { column: col.id, before: i.number }" @drop.prevent.stop="drop(col.id, i.number)"
            >
              <div class="flex flex-col gap-1 p-3 pr-1">
                <div class="flex items-start gap-1">
                  <!-- The title's link covers the card (stretched), so the menu button stays a button, not a link inside a link. -->
                  <nuxt-link :to="repoPath(owner, name, 'issues', String(i.number))" class="stretched flex-1 text-body-medium text-on-surface no-underline" draggable="false">
                    {{ i.title }}
                  </nuxt-link>
                  <v-menu v-if="data?.canWrite">
                    <template #activator="{ props: menu }">
                      <v-btn v-bind="menu" :icon="mdiDotsVertical" size="x-small" variant="text" class="card-action" :aria-label="`Move #${i.number}`" />
                    </template>
                    <v-list density="compact">
                      <v-list-item :prepend-icon="mdiArrowUp" title="Move up" @click="moveBy(i, -1)" />
                      <v-list-item :prepend-icon="mdiArrowDown" title="Move down" @click="moveBy(i, 1)" />
                      <v-divider />
                      <v-list-subheader>Move to</v-list-subheader>
                      <v-list-item
                        v-for="target in data!.columns.filter(c => c.id !== col.id)" :key="target.id" :prepend-icon="mdiArrowRight" :title="target.name"
                        @click="place(i, target.id)"
                      />
                    </v-list>
                  </v-menu>
                </div>
                <div v-if="i.labels.length" class="flex flex-wrap gap-1">
                  <issue-label v-for="l in i.labels" :key="l.id" :name="l.name" :color="l.color" size="small" />
                </div>
                <div class="flex items-center gap-2 text-body-small text-medium-emphasis pr-2">
                  <span>#{{ i.number }}</span>
                  <span v-if="i.spentSeconds || i.estimateMinutes" class="flex items-center gap-1" :class="{ 'text-error': i.estimateMinutes && i.spentSeconds > i.estimateMinutes * 60 }">
                    <v-icon :icon="mdiTimerOutline" size="14" />
                    <template v-if="i.spentSeconds">{{ formatDuration(i.spentSeconds) }}</template>
                    <template v-if="i.estimateMinutes">{{ i.spentSeconds ? '/' : 'est.' }} {{ formatDuration(i.estimateMinutes * 60) }}</template>
                  </span>
                  <v-spacer />
                  <avatar-stack :names="i.assignees" :size="22" />
                </div>
              </div>
            </div>
          </transition-group>
        </section>
        <v-form v-if="data?.canWrite" class="board-column shrink-0 flex gap-1 self-start snap-start" @submit.prevent="columns({ action: 'add', name: newColumn }); newColumn = ''">
          <v-text-field v-model="newColumn" placeholder="New column" density="compact" hide-details />
          <v-btn type="submit" :icon="mdiPlus" variant="tonal" :disabled="!newColumn" aria-label="Add column" />
        </v-form>
      </div>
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
.board-card {
  position: relative;
  border: thin solid rgba(var(--v-border-color), var(--v-border-opacity));
  cursor: grab;
  transition:
    box-shadow 150ms,
    opacity 150ms;
}
.board-card:hover {
  box-shadow: 0 2px 8px rgb(0 0 0 / 0.12);
}
.board-card.drop-before {
  box-shadow: 0 -3px 0 rgb(var(--v-theme-primary));
}
.stretched::after {
  content: '';
  position: absolute;
  inset: 0;
}
.card-action {
  position: relative;
  z-index: 1;
}

/* Cards slide to their new place (FLIP), and fade in and out of columns. */
.card-move,
.card-enter-active,
.card-leave-active {
  transition:
    transform 220ms cubic-bezier(0.2, 0, 0, 1),
    opacity 220ms;
}
.card-enter-from,
.card-leave-to {
  opacity: 0;
  transform: scale(0.96);
}
/* The leaving card steps out of the flow, so the others can slide into its place. */
.card-leave-active {
  position: absolute;
  width: calc(100% - 1rem);
}
@media (prefers-reduced-motion: reduce) {
  .card-move,
  .card-enter-active,
  .card-leave-active {
    transition: none;
  }
}
</style>
