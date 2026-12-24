<script setup lang="ts">
import type { Reaction } from '#shared/types/issues'

// The emoji under a text, each with how many put it there; a click adds yours or takes it back.
defineProps<{ reactions: Reaction[], disabled?: boolean }>()
const emit = defineEmits<{ react: [emoji: string, on: boolean] }>()

/** "alice, bob and 3 more". */
function who(people: string[]) {
  const names = people.slice(0, 10).join(', ')
  return people.length > 10 ? t('{names} and {count} more', { names, count: people.length - 10 }) : names
}
</script>

<template>
  <div v-if="reactions.length" class="flex flex-wrap gap-1 px-4 pb-3">
    <button
      v-for="r in reactions" :key="r.emoji" type="button" class="reaction" :class="{ mine: r.mine }" :disabled="disabled" :aria-pressed="r.mine"
      :title="who(r.people)" @click="emit('react', r.emoji, !r.mine)"
    >
      {{ r.emoji }} <span>{{ r.people.length }}</span>
    </button>
  </div>
</template>

<style scoped>
.reaction {
  display: inline-flex;
  align-items: center;
  gap: 0.375rem;
  padding: 0.125rem 0.625rem;
  border: thin solid rgba(var(--v-border-color), var(--v-border-opacity));
  border-radius: 999px;
  background: none;
  color: inherit;
  font: 500 0.8125rem/1.5 var(--v-font-body);
  cursor: pointer;
}
.reaction:disabled {
  cursor: default;
}
.reaction:not(:disabled):hover {
  background: rgba(var(--v-theme-on-surface), var(--v-hover-opacity));
}
.reaction.mine {
  border-color: rgb(var(--v-theme-primary));
  background: rgba(var(--v-theme-primary), 0.12);
}
</style>
