<script setup lang="ts">
import type { Density } from '~/utils/ui'

// Vuetify's VTable: a <table> (the default slot: thead, tbody) with its rows' heights and lines; #bottom under it.
withDefaults(defineProps<{ density?: Density, hover?: boolean }>(), { density: 'default' })
</script>

<template>
  <div class="table" :class="[`table--density-${density}`, { 'table--hover': hover }]">
    <div class="table__wrapper">
      <table>
        <slot />
      </table>
    </div>
    <slot name="bottom" />
  </div>
</template>

<style>
@layer components {
  .table {
    display: flex;
    flex-direction: column;
    max-width: 100%;
    border-radius: inherit;
    background: rgb(var(--v-theme-surface));
    color: color-mix(in srgb, rgb(var(--v-theme-on-surface)) calc(var(--v-high-emphasis-opacity) * 100%), transparent);
    font-size: 0.875rem;
    line-height: 1.5;
  }
  .table--density-default {
    --table-header-height: 56px;
    --table-row-height: 52px;
  }
  .table--density-comfortable {
    --table-header-height: 48px;
    --table-row-height: 44px;
  }
  .table--density-compact {
    --table-header-height: 40px;
    --table-row-height: 36px;
  }
  .table__wrapper {
    flex: 1 1 auto;
    overflow: auto;
    border-radius: inherit;
  }
  .table__wrapper > table {
    width: 100%;
    border-spacing: 0;
  }
  .table__wrapper > table > * > tr > :is(td, th) {
    padding: 0 16px;
    transition: background 0.28s cubic-bezier(0.4, 0, 0.2, 1);
  }
  .table__wrapper > table > * > tr > td {
    height: var(--table-row-height);
  }
  .table__wrapper > table > * > tr > th {
    height: var(--table-header-height);
    font-size: inherit;
    font-weight: 500;
    text-align: start;
    user-select: none;
  }
  .table__wrapper > table > thead > tr > th {
    border-bottom: thin solid rgba(var(--v-border-color), var(--v-border-opacity));
  }
  .table__wrapper > table > tbody > tr:not(:last-child) > :is(td, th) {
    border-bottom: thin solid rgba(var(--v-border-color), var(--v-border-opacity));
  }
  .table--hover > .table__wrapper > table > tbody > tr > td {
    position: relative;
  }
  .table--hover > .table__wrapper > table > tbody > tr:hover > td::after {
    content: '';
    position: absolute;
    inset: 0;
    background: rgba(var(--v-border-color), var(--v-hover-opacity));
    pointer-events: none;
  }
}
</style>
