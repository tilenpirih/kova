<script setup lang="ts">
import type { Density } from '~/utils/ui'
import { LIST } from '~/utils/ui'

// Vuetify's VList: a surface its items share their density, lines, nav look and active colour through.
// v-model:selected (an array, as Vuetify's) makes items with a `value` pickable; `mandatory` keeps one picked.
const props = withDefaults(defineProps<{
  density?: Density
  lines?: 'one' | 'two' | 'three'
  nav?: boolean
  slim?: boolean
  color?: string
  mandatory?: boolean
}>(), { density: 'default', lines: 'one' })
const selected = defineModel<unknown[]>('selected')

provide(LIST, {
  density: () => props.density,
  lines: () => props.lines,
  nav: () => props.nav,
  slim: () => props.slim,
  color: () => props.color,
  ...(selected.value === undefined
    ? {}
    : {
        selected: value => !!selected.value?.includes(value),
        select: value => {
          if (!selected.value?.includes(value))
            selected.value = [value]
          else if (!props.mandatory)
            selected.value = []
        },
      }),
})
</script>

<template>
  <div class="list" :class="[`list--density-${density}`, { 'list--nav': nav }]">
    <slot />
  </div>
</template>

<style>
@layer components {
  .list {
    position: relative;
    overflow: auto;
    padding: 8px 0;
    background: rgb(var(--v-theme-surface));
    color: color-mix(in srgb, rgb(var(--v-theme-on-surface)) calc(var(--v-high-emphasis-opacity) * 100%), transparent);
    outline: none;
  }
  .list--nav {
    padding-inline: 8px;
  }
  .list--nav .list-item:not(:first-child) {
    margin-top: 4px;
  }
  .list-subheader {
    display: flex;
    align-items: center;
    min-height: 40px;
    padding-inline: 16px;
    background: inherit;
    color: color-mix(
      in srgb,
      rgb(var(--v-theme-on-surface)) calc(var(--v-medium-emphasis-opacity) * 100%),
      transparent
    );
    font-size: 0.875rem;
    font-weight: 400;
    line-height: 1.375rem;
  }
  .list--density-compact .list-subheader {
    min-height: 32px;
  }
  .list--nav .list-subheader {
    padding-inline-start: 8px;
    font-size: 0.75rem;
  }
}
</style>
