<script setup lang="ts">
import type { IssueSummary } from '#shared/types/issues'
import { mdiArrowDown, mdiArrowRight, mdiArrowUp, mdiDotsVertical, mdiTimerOutline } from '@mdi/js'

// A kanban card: the issue's title (its link covers the card), labels, number, tracked time and people; a menu moves
// it (phones, keyboards). Dragging is the board's (useDragSort): data-drag and the pointer handler fall through to the
// root. `showRepo` on boards that span repos; `sortable: false` where the order isn't the board's ("done").
withDefaults(defineProps<{ issue: IssueSummary, canWrite: boolean, targets: { key: string, name: string }[], showRepo?: boolean, sortable?: boolean }>(), { sortable: true })
const emit = defineEmits<{ up: [], down: [], to: [key: string] }>()
</script>

<template>
  <div class="board-card rounded-lg bg-surface" :class="{ 'cursor-grab': canWrite }" @dragstart.prevent>
    <div class="flex flex-col gap-1 p-3 pr-1">
      <div v-if="showRepo" class="text-label-small text-medium-emphasis pr-2 truncate">
        {{ issue.repo }}
      </div>
      <div class="flex items-start gap-1">
        <!-- The title's link covers the card (stretched), so the menu button stays a button, not a link inside a link. -->
        <nuxt-link :to="repoPath(issue.owner, issue.repo, 'issues', String(issue.number))" class="stretched flex-1 text-body-medium text-on-surface no-underline">
          {{ issue.title }}
        </nuxt-link>
        <v-menu v-if="canWrite">
          <template #activator="{ props: menu }">
            <v-btn v-bind="menu" :icon="mdiDotsVertical" size="x-small" variant="text" class="card-action" :aria-label="`Move #${issue.number}`" />
          </template>
          <v-list density="compact">
            <template v-if="sortable">
              <v-list-item :prepend-icon="mdiArrowUp" title="Move up" @click="emit('up')" />
              <v-list-item :prepend-icon="mdiArrowDown" title="Move down" @click="emit('down')" />
              <v-divider />
            </template>
            <v-list-subheader>Move to</v-list-subheader>
            <v-list-item v-for="t in targets" :key="t.key" :prepend-icon="mdiArrowRight" :title="t.name" @click="emit('to', t.key)" />
          </v-list>
        </v-menu>
      </div>
      <div v-if="issue.labels.length" class="flex flex-wrap gap-1">
        <issue-label v-for="l in issue.labels" :key="l.id" :name="l.name" :color="l.color" size="small" />
      </div>
      <div class="flex items-center gap-2 text-body-small text-medium-emphasis pr-2">
        <span>#{{ issue.number }}</span>
        <span
          v-if="issue.spentSeconds || issue.estimateMinutes" class="flex items-center gap-1"
          :class="{ 'text-error': issue.estimateMinutes && issue.spentSeconds > issue.estimateMinutes * 60 }"
        >
          <v-icon :icon="mdiTimerOutline" size="14" />
          <template v-if="issue.spentSeconds">{{ formatDuration(issue.spentSeconds) }}</template>
          <template v-if="issue.estimateMinutes">{{ issue.spentSeconds ? '/' : 'est.' }} {{ formatDuration(issue.estimateMinutes * 60) }}</template>
        </span>
        <v-spacer />
        <avatar-stack :names="issue.assignees" :size="22" />
      </div>
    </div>
  </div>
</template>

<style>
/* Global: the boards' TransitionGroups and useDragSort set these classes on cards, from outside. */
.board-card {
  position: relative;
  border: thin solid rgba(var(--v-border-color), var(--v-border-opacity));
  user-select: none;
  -webkit-touch-callout: none;
  transition: box-shadow 150ms;
}
.board-card:hover {
  box-shadow: 0 2px 8px rgb(0 0 0 / 0.12);
}
.board-card .stretched::after {
  content: '';
  position: absolute;
  inset: 0;
}
.board-card .card-action {
  position: relative;
  z-index: 1;
}
/* With a mouse, a card's menu shows on hover; touch screens keep it. */
@media (hover: hover) {
  .board-card:not(:hover, :focus-within) .card-action {
    opacity: 0;
  }
}

/* Where a dragged card or column would land: a gap its size. */
.board-gap {
  outline: 2px dashed rgba(var(--v-theme-primary), 0.5);
  outline-offset: -2px;
  border-color: transparent;
  background: rgba(var(--v-theme-primary), 0.06);
  box-shadow: none;
}
.board-gap > * {
  visibility: hidden;
}

/* Cards and columns slide to their new place (FLIP); cards fade in and out of columns. */
.card-move,
.card-enter-active,
.card-leave-active,
.column-move {
  transition:
    transform 250ms cubic-bezier(0.2, 0, 0, 1),
    opacity 200ms;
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
/* The gap jumps between columns at once; only the cards around it slide. */
.board-gap.card-enter-active,
.board-gap.card-leave-active {
  transition: none;
}
.board-gap.card-leave-active {
  display: none;
}
@media (prefers-reduced-motion: reduce) {
  .card-move,
  .card-enter-active,
  .card-leave-active,
  .column-move {
    transition: none;
  }
}
</style>
