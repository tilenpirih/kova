<script setup lang="ts">
const props = defineProps<{ name: string, color: string, size?: string }>()

// Dark or white text, whichever contrasts more with the label's colour (WCAG: #1b1b21's luminance is 0.0112).
const text = computed(() => {
  const [r, g, b] = [1, 3, 5].map(i => Number.parseInt(props.color.slice(i, i + 2), 16) / 255).map(c => c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)
  const l = 0.2126 * r! + 0.7152 * g! + 0.0722 * b! + 0.05
  return l / 0.0612 > 1.05 / l ? '#1b1b21' : '#ffffff'
})
</script>

<template>
  <span class="issue-label" :class="size === 'small' ? 'text-label-small' : 'text-label-medium'" :style="{ background: color, color: text }">{{ name }}</span>
</template>

<style scoped>
.issue-label {
  display: inline-flex;
  align-items: center;
  padding: 0 0.6em;
  border-radius: 999px;
  line-height: 1.6;
  white-space: nowrap;
}
</style>
