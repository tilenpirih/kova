<script setup lang="ts">
// Several people in little space: avatars overlapping, the first `max`, then "+N".
const props = withDefaults(defineProps<{ names: string[], size?: number, max?: number }>(), { size: 24, max: 3 })
const shown = computed(() => props.names.slice(0, props.max))
const more = computed(() => props.names.length - shown.value.length)
</script>

<template>
  <span v-if="names.length" class="avatar-stack inline-flex items-center" :title="names.join(', ')">
    <user-avatar v-for="n in shown" :key="n" :name="n" :size="size" :tooltip="false" />
    <app-avatar v-if="more" :size="size" color="surface-container-highest" class="text-label-small">+{{ more }}</app-avatar>
  </span>
</template>

<style scoped>
.avatar-stack > * + * {
  margin-left: -6px;
}
/* A ring in the page's colour, so overlapping avatars stay apart. */
.avatar-stack > * {
  box-shadow: 0 0 0 2px rgb(var(--v-theme-surface));
}
</style>
