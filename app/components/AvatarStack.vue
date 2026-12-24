<script setup lang="ts">
// Several people in little space: avatars overlapping, the first `max`, then "+N".
const props = withDefaults(defineProps<{ names: string[], size?: number, max?: number }>(), { size: 24, max: 3 })
const shown = computed(() => props.names.slice(0, props.max))
const more = computed(() => props.names.length - shown.value.length)
</script>

<template>
  <!-- A ring in the page's colour, so overlapping avatars stay apart. -->
  <span v-if="names.length" class="inline-flex items-center [&>*]:shadow-[0_0_0_2px_rgb(var(--v-theme-surface))] [&>*+*]:-ml-1.5" :title="names.join(', ')">
    <user-avatar v-for="n in shown" :key="n" :name="n" :size="size" :tooltip="false" />
    <v-avatar v-if="more" :size="size" color="surface-container-highest" class="text-label-small">+{{ more }}</v-avatar>
  </span>
</template>
