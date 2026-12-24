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
      v-for="r in reactions" :key="r.emoji" type="button"
      class="hairline inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full font-body font-500 text-[0.8125rem] leading-normal text-inherit cursor-pointer disabled:cursor-default"
      :class="r.mine ? 'border-primary bg-primary/12' : 'bg-transparent enabled:hover:bg-on-surface/4'" :disabled="disabled" :aria-pressed="r.mine"
      :title="who(r.people)" @click="emit('react', r.emoji, !r.mine)"
    >
      {{ r.emoji }} <span>{{ r.people.length }}</span>
    </button>
  </div>
</template>
