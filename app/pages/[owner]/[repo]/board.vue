<script setup lang="ts">
import type { Repo } from '#shared/types/git'
import type { BoardColumn, IssueSummary } from '#shared/types/issues'
import { mdiCheck, mdiDeleteOutline, mdiPencilOutline, mdiPlus, mdiTimerOutline } from '@mdi/js'

// The kanban board: drag issues between columns and up and down. The last column is "done": dropping an issue there
// closes it; dragging it out reopens it.
const props = defineProps<{ repo: Repo }>()
const { owner, name } = props.repo
const api = `/api/repos/${owner}/${name}/board`
useHead({ title: () => `Board · ${owner}/${name}` })

const { data, refresh } = await useFetch<{ columns: BoardColumn[], issues: IssueSummary[], canWrite: boolean }>(api)
const error = ref('')
const inColumn = (id: number) => (data.value?.issues ?? []).filter(i => i.columnId === id)

// Dragging: the issue's number while it moves, and where it would land.
const dragged = ref<number>()
const over = ref<{ column: number, before?: number }>()
async function drop(columnId: number, beforeNumber?: number) {
  const issue = data.value?.issues.find(i => i.number === dragged.value)
  dragged.value = over.value = undefined
  if (!issue || !data.value?.canWrite)
    return
  // Between its new neighbours: half-way, so nothing else has to move.
  const rest = inColumn(columnId).filter(i => i.number !== issue.number)
  const index = beforeNumber === undefined ? rest.length : rest.findIndex(i => i.number === beforeNumber)
  const prev = rest[index - 1]?.position
  const next = rest[index]?.position
  const position = prev === undefined ? (next === undefined ? 0 : next - 1) : next === undefined ? prev + 1 : (prev + next) / 2
  // Shown at once; the server's answer follows.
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
    <div class="flex-1 min-h-0 overflow-x-auto">
      <div class="flex gap-3 p-4 h-full">
        <section
          v-for="(col, ci) in data?.columns" :key="col.id"
          class="w-76 shrink-0 flex flex-col rounded-xl bg-surface-container-low"
          :class="{ 'outline outline-2 outline-primary': over?.column === col.id && over.before === undefined }"
          @dragover.prevent="over = { column: col.id }" @drop.prevent="drop(col.id)"
        >
          <header class="flex items-center gap-1 pl-3 pr-1 py-2">
            <v-text-field
              v-if="renaming === col.id" v-model="renameText" density="compact" hide-details autofocus
              @keyup.enter="columns({ action: 'rename', id: col.id, name: renameText }); renaming = undefined" @keyup.esc="renaming = undefined"
            />
            <template v-else>
              <span class="text-title-small">{{ col.name }}</span>
              <v-chip size="x-small" class="ml-1" :text="String(inColumn(col.id).length)" />
              <v-icon v-if="ci === data!.columns.length - 1" :icon="mdiCheck" size="16" class="ml-1 text-medium-emphasis" title="Issues here are closed" />
            </template>
            <v-spacer />
            <template v-if="data?.canWrite">
              <v-btn :to="{ path: repoPath(owner, name, 'issues', 'new'), query: { column: col.id } }" :icon="mdiPlus" size="x-small" variant="text" :aria-label="`New issue in ${col.name}`" />
              <v-btn :icon="mdiPencilOutline" size="x-small" variant="text" :aria-label="`Rename ${col.name}`" @click="renaming = col.id; renameText = col.name" />
              <v-btn :icon="mdiDeleteOutline" size="x-small" variant="text" :aria-label="`Delete ${col.name}`" @click="columns({ action: 'delete', id: col.id })" />
            </template>
          </header>
          <div class="flex-1 flex flex-col gap-2 px-2 pb-2 overflow-y-auto min-h-12">
            <v-card
              v-for="i in inColumn(col.id)" :key="i.number" :draggable="data?.canWrite" variant="flat"
              class="board-card" :class="{ 'opacity-40': dragged === i.number, 'border-t-2 border-primary': over?.before === i.number }"
              :to="repoPath(owner, name, 'issues', String(i.number))"
              @dragstart="dragged = i.number" @dragend="dragged = over = undefined"
              @dragover.prevent.stop="over = { column: col.id, before: i.number }" @drop.prevent.stop="drop(col.id, i.number)"
            >
              <div class="flex flex-col gap-1 p-3">
                <span class="text-body-medium">{{ i.title }}</span>
                <div v-if="i.labels.length" class="flex flex-wrap gap-1">
                  <issue-label v-for="l in i.labels" :key="l.id" :name="l.name" :color="l.color" size="small" />
                </div>
                <div class="flex items-center gap-2 text-body-small text-medium-emphasis">
                  <span>#{{ i.number }}</span>
                  <span v-if="i.spentSeconds || i.estimateMinutes" class="flex items-center gap-1">
                    <v-icon :icon="mdiTimerOutline" size="14" />{{ formatDuration(i.spentSeconds) }}<template v-if="i.estimateMinutes">
                      / {{ formatDuration(i.estimateMinutes * 60) }}
                    </template>
                  </span>
                  <v-spacer />
                  <v-avatar v-if="i.assignee" color="primary" size="22" class="text-label-small" :title="i.assignee">
                    {{ i.assignee[0]!.toUpperCase() }}
                  </v-avatar>
                </div>
              </div>
            </v-card>
          </div>
        </section>
        <v-form v-if="data?.canWrite" class="w-64 shrink-0 flex gap-1 self-start" @submit.prevent="columns({ action: 'add', name: newColumn }); newColumn = ''">
          <v-text-field v-model="newColumn" placeholder="New column" density="compact" hide-details />
          <v-btn type="submit" :icon="mdiPlus" variant="tonal" :disabled="!newColumn" aria-label="Add column" />
        </v-form>
      </div>
    </div>
  </div>
</template>

<style scoped>
.board-card {
  border: thin solid rgba(var(--v-border-color), var(--v-border-opacity));
  cursor: grab;
}
</style>
