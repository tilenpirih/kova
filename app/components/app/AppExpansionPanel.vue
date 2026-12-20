<script setup lang="ts">
import { mdiChevronDown, mdiChevronUp } from '@mdi/js'

// One of <app-expansion-panels>: the #title slot in its <summary>, the default slot rendered from its first opening.
defineProps<{ titleClass?: string, bgColor?: 'transparent' }>()
const name = inject<string>('expansion-panels')
const open = ref(false)
const rendered = ref(false)
function toggle(e: Event) {
  open.value = (e.target as HTMLDetailsElement).open
  rendered.value ||= open.value
}
</script>

<template>
  <details class="expansion-panel" :name :style="bgColor && { '--panel-bg': bgColor }" @toggle="toggle">
    <summary class="expansion-panel-title" :class="titleClass">
      <slot name="title" />
      <span class="expansion-panel-title__icon"><app-icon :icon="open ? mdiChevronUp : mdiChevronDown" /></span>
    </summary>
    <div v-if="rendered" class="expansion-panel-text">
      <slot />
    </div>
  </details>
</template>
