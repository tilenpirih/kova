<script setup lang="ts">
const props = defineProps<{ name: string, color: string, size?: string }>()

// Near-black or white text, whichever has more contrast on the label's colour (WCAG's relative luminance; they are
// even at 0.196).
const text = computed(() => {
  const [r, g, b] = [1, 3, 5].map(i => Number.parseInt(props.color.slice(i, i + 2), 16) / 255).map(c => c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b! > 0.196 ? '#1b1b21' : '#ffffff'
})
</script>

<template>
  <span class="inline-flex items-center rounded-full px-[0.6em] leading-[1.6] whitespace-nowrap" :class="size === 'small' ? 'text-label-small' : 'text-label-medium'" :style="{ background: color, color: text }">{{ name }}</span>
</template>
