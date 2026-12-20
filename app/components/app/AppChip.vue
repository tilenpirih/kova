<script setup lang="ts">
import type { RouteLocationRaw } from 'vue-router'
import { mdiCheck, mdiCloseCircle } from '@mdi/js'
import { RouterLink } from 'vue-router'
import { CHIP_GROUP } from '~/utils/ui'

// Vuetify's VChip: a small label (tonal unless told), a link with `to` or `href`, or one to pick in <app-chip-group>
// (with `filter`, a tick while picked). `closable` adds a close button that emits click:close.
const props = withDefaults(defineProps<{
  text?: string | number
  variant?: 'tonal' | 'outlined' | 'flat' | 'elevated' | 'text'
  size?: 'x-small' | 'small' | 'default'
  color?: string
  prependIcon?: string
  label?: boolean
  to?: RouteLocationRaw
  href?: string
  value?: unknown
  filter?: boolean
  closable?: boolean
}>(), { variant: 'tonal', size: 'default', value: undefined })
const emit = defineEmits<{ 'click:close': [MouseEvent] }>()

const group = props.value !== undefined ? inject(CHIP_GROUP, null) : null
const selected = computed(() => !!group?.selected(props.value))
const tag = computed(() => props.to ? RouterLink : props.href ? 'a' : group ? 'button' : 'span')
const link = computed(() => !!(props.to || props.href || group))
</script>

<template>
  <component
    :is="tag"
    v-bind="to ? { to } : { href }"
    :type="tag === 'button' ? 'button' : undefined"
    :aria-pressed="group ? selected : undefined"
    class="chip"
    :class="[`chip--${variant}`, `chip--size-${size}`, selected && group?.selectedClass(), {
      'chip--label': label,
      'chip--link': link,
      'chip--colored': color,
    }]"
    :style="colorVars(color)"
    @click="group?.toggle(value)"
    @pointerdown="link && ripple($event)"
  >
    <span v-if="filter && selected" class="chip__filter"><app-icon :icon="mdiCheck" /></span>
    <span v-if="prependIcon" class="chip__prepend"><app-icon :icon="prependIcon" /></span>
    <span class="chip__content"><slot>{{ text }}</slot></span>
    <button v-if="closable" type="button" class="chip__close" :aria-label="t('Close')" @click.stop="emit('click:close', $event)">
      <app-icon :icon="mdiCloseCircle" />
    </button>
  </component>
</template>

<style>
@layer components {
  .chip {
    --chip-gap: 6px;
    position: relative;
    display: inline-flex;
    align-items: center;
    max-width: 100%;
    min-width: 0;
    height: var(--chip-height);
    padding: 0 12px;
    overflow: hidden;
    border: 0 solid rgba(var(--v-border-color), var(--v-border-opacity));
    border-radius: 9999px;
    font-size: 0.875rem;
    font-weight: 400;
    text-decoration: none;
    white-space: nowrap;
    vertical-align: middle;
    --chip-height: 32px;
  }
  .chip--size-x-small {
    --chip-height: 20px;
    --chip-gap: 4px;
    padding: 0 8px;
    font-size: 0.625rem;
  }
  .chip--size-small {
    --chip-height: 26px;
    --chip-gap: 5px;
    padding: 0 10px;
    font-size: 0.75rem;
  }
  .chip .icon {
    font-size: calc(1em * 1.2857142857);
  }
  .chip--label {
    border-radius: 4px;
  }
  .chip--tonal,
  .chip--outlined,
  .chip--text {
    background: transparent;
    color: inherit;
  }
  .chip--colored:is(.chip--tonal, .chip--outlined, .chip--text) {
    color: rgb(var(--c));
  }
  .chip--outlined {
    border: thin solid currentColor;
  }
  .chip--tonal::after {
    content: '';
    position: absolute;
    inset: 0;
    border-radius: inherit;
    background: currentColor;
    opacity: var(--v-activated-opacity);
    pointer-events: none;
  }
  .chip--flat,
  .chip--elevated {
    background: rgb(var(--v-theme-surface-variant));
    color: rgb(var(--v-theme-on-surface-variant));
  }
  .chip--colored:is(.chip--flat, .chip--elevated) {
    --v-theme-overlay-multiplier: var(--c-overlay);
    background: rgb(var(--c));
    color: rgb(var(--on-c));
  }
  .chip--link {
    cursor: pointer;
    user-select: none;
  }
  .chip--link::before {
    content: '';
    position: absolute;
    inset: 0;
    border-radius: inherit;
    background: currentColor;
    opacity: 0;
    pointer-events: none;
    transition: opacity 0.2s ease-in-out;
  }
  .chip--link:hover::before {
    opacity: calc(var(--v-hover-opacity) * var(--v-theme-overlay-multiplier));
  }
  .chip--link:focus-visible::before {
    opacity: calc(var(--v-focus-opacity) * var(--v-theme-overlay-multiplier));
  }
  button.chip {
    font-family: inherit;
  }
  .chip__content,
  .chip__prepend,
  .chip__filter {
    display: inline-flex;
    align-items: center;
  }
  .chip__prepend,
  .chip__filter {
    margin-inline: calc(-1 * var(--chip-gap)) var(--chip-gap);
  }
  .chip__close {
    display: inline-flex;
    align-items: center;
    margin-inline: var(--chip-gap) calc(-1 * var(--chip-gap));
    padding: 0;
    border: 0;
    background: none;
    color: inherit;
    font-size: 18px;
    max-height: 18px;
    cursor: pointer;
    user-select: none;
  }
  .chip__close .icon {
    font-size: 1em;
  }
}
</style>
