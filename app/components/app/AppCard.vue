<script setup lang="ts">
import type { RouteLocationRaw } from 'vue-router'
import { RouterLink } from 'vue-router'

// Vuetify's VCard: a surface (elevated, flat, outlined or tonal) with an optional title, subtitle and icon (a card
// item), text, and whatever goes in. Inside, plain elements take its parts' classes: card-title, card-subtitle,
// card-text, card-actions (whose buttons are text buttons, as Vuetify's defaults made them: say so on each).
const props = withDefaults(defineProps<{
  title?: string | number
  subtitle?: string | number
  text?: string | number
  prependIcon?: string
  variant?: 'elevated' | 'flat' | 'outlined' | 'tonal'
  color?: string
  to?: RouteLocationRaw
  href?: string
  rounded?: string
  minWidth?: string | number
  maxWidth?: string | number
}>(), { variant: 'elevated' })

const tag = computed(() => props.to ? RouterLink : props.href ? 'a' : 'div')
const style = computed(() => ({ ...colorVars(props.color), minWidth: unit(props.minWidth), maxWidth: unit(props.maxWidth) }))
</script>

<template>
  <component
    :is="tag"
    v-bind="to ? { to } : { href }"
    class="card"
    :class="[`card--${variant}`, rounded && `rounded-${rounded}`, { 'card--link': to || href, 'card--colored': color }]"
    :style="style"
  >
    <app-card-item v-if="title || subtitle || prependIcon || $slots.append || $slots.title" :title :subtitle :prepend-icon>
      <template v-if="$slots.title" #title>
        <slot name="title" />
      </template>
      <template v-if="$slots.append" #append>
        <slot name="append" />
      </template>
    </app-card-item>
    <div v-if="text" class="card-text">
      {{ text }}
    </div>
    <slot />
  </component>
</template>

<style>
@layer components {
  .card {
    position: relative;
    z-index: 0;
    display: block;
    overflow: hidden;
    padding: 0;
    border: 0 solid rgba(var(--v-border-color), var(--v-border-opacity));
    border-radius: 4px;
    overflow-wrap: break-word;
    text-decoration: none;
    transition:
      box-shadow 0.28s cubic-bezier(0.4, 0, 0.2, 1),
      opacity 0.28s,
      background 0.28s,
      color 0.28s;
  }
  .card--elevated,
  .card--flat {
    background: rgb(var(--v-theme-surface));
    color: color-mix(in srgb, rgb(var(--v-theme-on-surface)) calc(var(--v-high-emphasis-opacity) * 100%), transparent);
  }
  .card--elevated {
    box-shadow:
      0 1px 2px 0 rgba(var(--v-shadow-color), 0.3),
      0 1px 3px 1px rgba(var(--v-shadow-color), 0.15);
  }
  :is(.card--elevated, .card--flat).card--colored {
    --v-theme-overlay-multiplier: var(--c-overlay);
    background: rgb(var(--c));
    color: rgb(var(--on-c));
  }
  .card--outlined,
  .card--tonal {
    background: transparent;
    color: inherit;
  }
  .card--outlined {
    border: thin solid currentColor;
  }
  :is(.card--outlined, .card--tonal).card--colored {
    color: rgb(var(--c));
  }
  .card--tonal::after {
    content: '';
    position: absolute;
    inset: 0;
    z-index: -1;
    border-radius: inherit;
    background: currentColor;
    opacity: var(--v-activated-opacity);
    pointer-events: none;
  }
  .card--link {
    cursor: pointer;
  }
  .card--link::before {
    content: '';
    position: absolute;
    inset: 0;
    border-radius: inherit;
    background: currentColor;
    opacity: 0;
    pointer-events: none;
    transition: opacity 0.28s cubic-bezier(0.4, 0, 0.2, 1);
  }
  .card--link:hover::before {
    opacity: calc(var(--v-hover-opacity) * var(--v-theme-overlay-multiplier));
  }
  .card--link:focus-visible::before {
    opacity: calc(var(--v-focus-opacity) * var(--v-theme-overlay-multiplier));
  }

  .card-item {
    display: grid;
    flex: none;
    grid-template-areas: 'prepend content append';
    grid-template-columns: max-content auto max-content;
    align-items: center;
    padding: 0.625rem 1rem;
  }
  .card-item__prepend,
  .card-item__append {
    display: flex;
    align-items: center;
  }
  .card-item__prepend {
    grid-area: prepend;
    padding-inline-end: 0.5rem;
  }
  .card-item__prepend > .icon {
    font-size: 24px;
  }
  .card-item__append {
    grid-area: append;
    padding-inline-start: 0.5rem;
  }
  .card-item__content {
    grid-area: content;
    align-self: center;
    overflow: hidden;
  }
  /* Vuetify keeps a card's title and subtitle on one line and cuts the rest: on a phone that loses what they say. */
  .card-title {
    display: block;
    flex: none;
    min-width: 0;
    overflow: hidden;
    padding: 0.5rem 1rem;
    font-size: 1.375rem;
    font-weight: 400;
    letter-spacing: normal;
    line-height: 1.2727272727;
    hyphens: auto;
    white-space: normal;
    overflow-wrap: anywhere;
  }
  .card-item .card-title {
    padding: 0;
  }
  .card-subtitle {
    display: block;
    flex: none;
    overflow: hidden;
    padding: 0 1rem;
    opacity: var(--v-medium-emphasis-opacity);
    font-size: 0.875rem;
    font-weight: 400;
    letter-spacing: 0.0178571429em;
    line-height: 1.4285714286;
    white-space: normal;
    overflow-wrap: anywhere;
  }
  .card-item .card-subtitle {
    padding: 0 0 0.25rem;
  }
  .card-text {
    flex: 1 1 auto;
    padding: 1rem;
    font-size: 0.875rem;
    font-weight: 400;
    letter-spacing: 0.0178571429em;
    line-height: 1.4285714286;
  }
  :is(.card-item, .card-title) + .card-text,
  .card-title + .card-actions {
    padding-top: 0;
  }
  .card-actions {
    display: flex;
    flex: none;
    align-items: center;
    gap: 0.5rem;
    min-height: 52px;
    padding: 0.5rem;
  }
  @media (forced-colors: active) {
    .card--elevated,
    .card--flat {
      border: thin solid;
    }
  }
}
</style>
