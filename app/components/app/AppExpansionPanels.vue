<script setup lang="ts">
// Vuetify's VExpansionPanels as this app uses them (accordion, flat): native <details> sharing a name, so opening one
// closes the others. `tile` drops the corners.
defineProps<{ tile?: boolean }>()
provide('expansion-panels', `panels-${useId()}`)
</script>

<template>
  <div class="expansion-panels" :class="{ 'expansion-panels--tile': tile }">
    <slot />
  </div>
</template>

<style>
@layer components {
  .expansion-panels {
    position: relative;
    z-index: 1;
    display: flex;
    flex-wrap: wrap;
    width: 100%;
    border-radius: 4px;
  }
  .expansion-panels > :first-child {
    border-top-left-radius: inherit;
    border-top-right-radius: inherit;
  }
  .expansion-panels > :last-child {
    border-bottom-left-radius: inherit;
    border-bottom-right-radius: inherit;
  }
  .expansion-panels--tile {
    border-radius: 0;
  }
  .expansion-panel {
    position: relative;
    flex: 1 0 100%;
    max-width: 100%;
    background-color: var(--panel-bg, rgb(var(--v-theme-surface)));
    color: color-mix(in srgb, rgb(var(--v-theme-on-surface)) calc(var(--v-high-emphasis-opacity) * 100%), transparent);
    interpolate-size: allow-keywords;
  }
  .expansion-panel::details-content {
    block-size: 0;
    overflow: hidden;
    transition:
      block-size 0.3s cubic-bezier(0.4, 0, 0.2, 1),
      content-visibility 0.3s allow-discrete;
  }
  .expansion-panel[open]::details-content {
    block-size: auto;
  }
  /* border-box by hand: <details> slots its summary and contents into its own shadow tree, so they don't inherit the
     page's box-sizing. */
  .expansion-panel-title,
  .expansion-panel-text {
    box-sizing: border-box;
  }
  .expansion-panel-title {
    position: relative;
    display: flex;
    align-items: center;
    justify-content: space-between;
    width: 100%;
    min-height: 48px;
    padding: 16px 24px;
    border-radius: inherit;
    outline: none;
    font-size: 0.9375rem;
    line-height: 1;
    text-align: start;
    list-style: none;
    cursor: pointer;
    transition: min-height 0.3s cubic-bezier(0.4, 0, 0.2, 1);
  }
  .expansion-panel-title::-webkit-details-marker {
    display: none;
  }
  .expansion-panel[open] > .expansion-panel-title {
    min-height: 64px;
    border-bottom-left-radius: 0;
    border-bottom-right-radius: 0;
  }
  .expansion-panel-title::before,
  .expansion-panel-title::after {
    content: '';
    position: absolute;
    inset: 0;
    border-radius: inherit;
    opacity: 0;
    pointer-events: none;
  }
  .expansion-panel-title::before {
    background: currentColor;
  }
  .expansion-panel-title::after {
    border: 2px solid currentColor;
    transition: opacity 0.2s ease-in-out;
  }
  .expansion-panel-title:hover::before {
    opacity: calc(var(--v-hover-opacity) * var(--v-theme-overlay-multiplier));
  }
  .expansion-panel-title:focus-visible::before {
    opacity: calc(var(--v-focus-opacity) * var(--v-theme-overlay-multiplier));
  }
  .expansion-panel-title:focus-visible::after {
    opacity: 0.25;
  }
  .expansion-panel-title__icon {
    display: inline-flex;
    margin-block: -4px;
    margin-inline-start: auto;
    user-select: none;
  }
  .expansion-panel-text {
    padding: 8px 24px 16px;
  }
  @media (forced-colors: active) {
    .expansion-panel {
      border: thin solid;
    }
  }
}
</style>
