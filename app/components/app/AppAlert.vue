<script setup lang="ts">
import type { Density } from '~/utils/ui'
import { mdiAlertCircle, mdiCheckCircle, mdiClose, mdiCloseCircle, mdiInformation } from '@mdi/js'

// Vuetify's VAlert, tonal (the only look this app uses): the type's colour and icon, a title, the text or the slot,
// and with `closable` a close button that emits click:close.
const props = withDefaults(defineProps<{
  type?: 'success' | 'info' | 'warning' | 'error'
  title?: string
  text?: string
  icon?: string
  density?: Density
  closable?: boolean
}>(), { density: 'default' })
defineEmits<{ 'click:close': [MouseEvent] }>()

const ICONS = { success: mdiCheckCircle, info: mdiInformation, warning: mdiAlertCircle, error: mdiCloseCircle }
const icon = computed(() => props.icon ?? (props.type && ICONS[props.type]))
</script>

<template>
  <div class="alert" :class="`alert--density-${density}`" :style="colorVars(type)" role="alert">
    <div v-if="icon" class="alert__prepend">
      <app-icon :icon="icon" />
    </div>
    <div class="alert__content">
      <div v-if="title" class="alert-title">
        {{ title }}
      </div>
      <slot>{{ text }}</slot>
    </div>
    <div v-if="closable" class="alert__close">
      <app-btn :icon="mdiClose" size="x-small" variant="text" :aria-label="t('Close')" @click="$emit('click:close', $event)" />
    </div>
  </div>
</template>

<style>
@layer components {
  .alert {
    position: relative;
    display: grid;
    flex: 1 1;
    grid-template-areas: 'prepend content append close' '. content . .';
    grid-template-columns: max-content auto max-content max-content;
    padding: 16px;
    overflow: hidden;
    border-radius: 4px;
    color: rgb(var(--c, var(--v-theme-on-surface)));
  }
  .alert::after {
    content: '';
    position: absolute;
    inset: 0;
    border-radius: inherit;
    background: currentColor;
    opacity: var(--v-activated-opacity);
    pointer-events: none;
  }
  .alert--density-compact {
    padding-block: 8px;
  }
  .alert--density-comfortable {
    padding-block: 12px;
  }
  .alert__prepend {
    display: flex;
    grid-area: prepend;
    align-items: center;
    align-self: flex-start;
    min-height: 1.75rem;
    margin-inline-end: 16px;
  }
  .alert__prepend > .icon {
    font-size: 1.75rem;
  }
  .alert__content {
    grid-area: content;
    align-self: center;
    overflow: hidden;
  }
  .alert:not(:has(.alert-title)) .alert__content {
    padding-block: calc((1.75rem - 1.5 * 1rem) / 2);
  }
  .alert-title {
    display: flex;
    align-items: center;
    align-self: center;
    font-size: 1.5rem;
    font-weight: 400;
    letter-spacing: normal;
    line-height: 1.75rem;
    hyphens: auto;
  }
  .alert__close {
    position: relative;
    z-index: 1;
    flex: 0 1 auto;
    grid-area: close;
    margin-inline-start: 16px;
  }
  .alert__close > .btn {
    margin-block: calc(-1 * (20px + 12px - 1.75rem) / 2);
  }
  @media (forced-colors: active) {
    .alert {
      border: thin solid;
    }
  }
}
</style>
