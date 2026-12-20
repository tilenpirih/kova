<script setup lang="ts">
import type { Density } from '~/utils/ui'
import { BTN_GROUP } from '~/utils/ui'

// Vuetify's VBtnGroup: buttons side by side as one, their variant, colour and density from here, flat, the height the
// group's; `divided` draws a line between them. <app-btn-toggle> is one with a selection.
const props = withDefaults(defineProps<{
  variant?: 'elevated' | 'flat' | 'tonal' | 'outlined' | 'text' | 'plain'
  color?: string
  density?: Density
  divided?: boolean
  toggle?: boolean
}>(), { density: 'default' })
provide(BTN_GROUP, {
  variant: () => props.variant,
  color: () => props.color,
  density: () => props.density,
  toggle: props.toggle,
})
</script>

<template>
  <div class="btn-group" :class="[`btn-group--density-${density}`, { 'btn-group--divided': divided }]">
    <slot />
  </div>
</template>

<style>
@layer components {
  .btn-group {
    display: inline-flex;
    flex-wrap: nowrap;
    max-width: 100%;
    min-width: 0;
    overflow: hidden;
    vertical-align: middle;
    border-radius: 4px;
    border-color: rgba(var(--v-border-color), var(--v-border-opacity));
    color: color-mix(in srgb, rgb(var(--v-theme-on-surface)) calc(var(--v-high-emphasis-opacity) * 100%), transparent);
  }
  .btn-group--density-default {
    height: 48px;
  }
  .btn-group--density-comfortable {
    height: 40px;
  }
  .btn-group--density-compact {
    height: 36px;
  }
  /* A menu or tooltip beside a button is no button: first and last are counted among the buttons. */
  .btn-group > .btn {
    height: auto;
    border-color: inherit;
    border-radius: 0;
    box-shadow: none;
  }
  .btn-group > .btn:has(~ .btn) {
    border-inline-end: none;
  }
  .btn-group > .btn ~ .btn {
    border-inline-start: none;
  }
  .btn-group > .btn:not(.btn ~ .btn) {
    border-start-start-radius: inherit;
    border-end-start-radius: inherit;
  }
  .btn-group > .btn:not(:has(~ .btn)) {
    border-start-end-radius: inherit;
    border-end-end-radius: inherit;
  }
  .btn-group--divided > .btn:has(~ .btn) {
    border-inline-end: thin solid rgba(var(--v-border-color), var(--v-border-opacity));
  }
  .btn-group > .btn--disabled:not(.btn--elevated, .btn--flat) {
    opacity: 1;
  }
  .btn-group > .btn--disabled:not(.btn--elevated, .btn--flat) > * {
    filter: opacity(0.26);
  }
  @media (forced-colors: active) {
    .btn-group,
    .btn-group > .btn {
      border-color: buttontext;
    }
    .btn-group > .btn--active {
      background-color: highlight;
      color: highlighttext;
    }
  }
}
</style>
