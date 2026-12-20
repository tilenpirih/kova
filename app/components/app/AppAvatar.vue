<script setup lang="ts">
// Vuetify's VAvatar: a circle (or `rounded`) filled with a theme colour, its initials or picture inside.
const props = withDefaults(defineProps<{ size?: number | string, color?: string, rounded?: string }>(), { size: 40 })
const style = computed(() => ({ ...colorVars(props.color), width: unit(props.size), height: unit(props.size) }))
</script>

<template>
  <div class="avatar" :class="[rounded ? `rounded-${rounded}` : 'rounded-full', { 'avatar--colored': color }]" :style>
    <slot />
  </div>
</template>

<style>
@layer components {
  .avatar {
    position: relative;
    display: inline-flex;
    flex: none;
    align-items: center;
    justify-content: center;
    overflow: hidden;
    line-height: normal;
    text-align: center;
    vertical-align: middle;
  }
  .avatar--colored {
    background: rgb(var(--c));
    color: rgb(var(--on-c));
  }
}
</style>
