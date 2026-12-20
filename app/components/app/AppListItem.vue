<script setup lang="ts">
import type { RouteLocationRaw } from 'vue-router'
import type { Density } from '~/utils/ui'
import { NuxtLink } from '#components'
import { LIST } from '~/utils/ui'

// Vuetify's VListItem: an icon (or the prepend slot), a title and subtitle (or the default slot), the append slot.
// A link with `to` (active while its route is, or only that route with `exact`) or `href`, a button with @click or a
// `value` in a pickable list, otherwise a plain row.
const props = withDefaults(defineProps<{
  title?: string | number
  subtitle?: string | number
  prependIcon?: string
  appendIcon?: string
  to?: RouteLocationRaw
  href?: string
  exact?: boolean
  replace?: boolean
  active?: boolean
  value?: unknown
  density?: Density
  lines?: 'one' | 'two' | 'three'
  /** A theme colour for its text while not active. */
  baseColor?: string
  rounded?: boolean | string
  disabled?: boolean
  onClick?: (e: MouseEvent) => void
}>(), { active: undefined, value: undefined, rounded: undefined })

const list = inject(LIST, null)
const pickable = computed(() => props.value !== undefined && !!list?.select)
const picked = computed(() => pickable.value && list!.selected!(props.value))
const link = computed(() => !!(props.to || props.href || props.onClick || pickable.value))
const tag = computed(() => props.to ? NuxtLink : props.href ? 'a' : link.value ? 'button' : 'div')
const active = computed(() => props.active ?? (picked.value || undefined))
const nav = computed(() => !!list?.nav())
const density = computed(() => props.density ?? list?.density() ?? 'default')
const lines = computed(() => props.lines ?? list?.lines() ?? 'one')
// A link's own active state: NuxtLink's class, unless `active` says otherwise.
const linkClasses = computed(() => props.to && active.value === undefined
  ? (props.exact ? { activeClass: '', exactActiveClass: 'list-item--active' } : { activeClass: 'list-item--active', exactActiveClass: '' })
  : { activeClass: '', exactActiveClass: '' })
const rounded = computed(() => props.rounded === true || (props.rounded === undefined && nav.value) ? 'list-item--rounded' : props.rounded ? `rounded-${props.rounded}` : undefined)
const style = computed(() => ({ ...colorVars(list?.color()), ...(props.baseColor ? { '--base': `var(--v-theme-${props.baseColor})` } : {}) }))

const filled = (text?: string | number) => text !== undefined && text !== ''

function onClick(e: MouseEvent) {
  if (pickable.value)
    list!.select!(props.value)
  props.onClick?.(e)
}
</script>

<template>
  <component
    :is="tag"
    :to="to"
    :href="href"
    :replace="to ? replace : undefined"
    v-bind="to ? linkClasses : {}"
    :type="tag === 'button' ? 'button' : undefined"
    :disabled="tag === 'button' && disabled ? true : undefined"
    :aria-selected="pickable ? picked : undefined"
    class="list-item"
    :class="[`list-item--density-${density}`, `list-item--${lines}-line`, rounded, {
      'list-item--link': link,
      'list-item--nav': nav,
      'list-item--slim': list?.slim(),
      'list-item--active': active,
      'list-item--disabled': disabled,
      'list-item--base': baseColor,
    }]"
    :style="style"
    @click="onClick"
    @pointerdown="link && !disabled && ripple($event)"
  >
    <div v-if="prependIcon || $slots.prepend" class="list-item__prepend">
      <slot name="prepend">
        <app-icon :icon="prependIcon!" />
      </slot>
      <div class="list-item__spacer" />
    </div>
    <div class="list-item__content">
      <div v-if="filled(title) || $slots.title" class="list-item-title">
        <slot name="title">
          {{ title }}
        </slot>
      </div>
      <div v-if="filled(subtitle) || $slots.subtitle" class="list-item-subtitle">
        <slot name="subtitle">
          {{ subtitle }}
        </slot>
      </div>
      <slot />
    </div>
    <div v-if="appendIcon || $slots.append" class="list-item__append">
      <slot name="append">
        <app-icon :icon="appendIcon!" />
      </slot>
      <div class="list-item__spacer" />
    </div>
  </component>
</template>

<style>
@layer components {
  .list-item {
    position: relative;
    display: grid;
    flex: none;
    grid-template-areas: 'prepend content append';
    grid-template-columns: max-content 1fr auto;
    align-items: center;
    width: 100%;
    max-width: 100%;
    padding: 4px 16px;
    border: 0;
    border-radius: 0;
    background: transparent;
    color: inherit;
    font: inherit;
    text-align: start;
    text-decoration: none;
    outline: none;
  }
  .list-item--rounded {
    border-radius: 4px;
  }
  .list-item--base {
    color: rgb(var(--base));
  }
  .list-item--active {
    color: rgb(var(--c, var(--v-theme-on-surface)));
  }
  .list-item--link {
    cursor: pointer;
  }
  .list-item--disabled {
    opacity: 0.6;
    pointer-events: none;
    user-select: none;
  }

  /* The hover, focus and active layer, and the focus ring. */
  .list-item::before,
  .list-item::after {
    content: '';
    position: absolute;
    inset: 0;
    border-radius: inherit;
    pointer-events: none;
  }
  .list-item::before {
    background: currentColor;
    opacity: 0;
    transition: opacity 0.2s ease-in-out;
  }
  .list-item--link:hover::before {
    opacity: calc(var(--v-hover-opacity) * var(--v-theme-overlay-multiplier));
  }
  .list-item--link:focus-visible::before {
    opacity: calc(var(--v-focus-opacity) * var(--v-theme-overlay-multiplier));
  }
  .list-item--active::before {
    opacity: calc(var(--v-activated-opacity) * var(--v-theme-overlay-multiplier));
  }
  .list-item--active:hover::before {
    opacity: calc((var(--v-activated-opacity) + var(--v-hover-opacity)) * var(--v-theme-overlay-multiplier));
  }
  .list-item--active:focus-visible::before {
    opacity: calc((var(--v-activated-opacity) + var(--v-focus-opacity)) * var(--v-theme-overlay-multiplier));
  }
  .list-item::after {
    border: 2px solid currentColor;
    border-radius: 4px;
    opacity: 0;
    transition: opacity 0.2s ease-in-out;
  }
  .list-item:focus-visible::after {
    opacity: calc(0.15 * var(--v-theme-overlay-multiplier));
  }

  .list-item__prepend,
  .list-item__append {
    display: flex;
    align-items: center;
    align-self: center;
  }
  .list-item__prepend {
    grid-area: prepend;
  }
  .list-item__append {
    grid-area: append;
  }
  .list-item__append .list-item__spacer {
    order: -1;
  }
  :is(.list-item__prepend, .list-item__append) > .icon {
    font-size: 24px;
    opacity: var(--v-medium-emphasis-opacity);
  }
  .list-item--active :is(.list-item__prepend, .list-item__append) > .icon {
    opacity: 1;
  }
  :is(.list-item__prepend, .list-item__append) > :is(.icon, .badge) ~ .list-item__spacer {
    width: 32px;
  }
  :is(.list-item__prepend, .list-item__append) > .avatar ~ .list-item__spacer {
    width: 16px;
  }
  .list-item--slim :is(.list-item__prepend, .list-item__append) > :is(.icon, .badge) ~ .list-item__spacer {
    width: 20px;
  }
  .list-item--slim :is(.list-item__prepend, .list-item__append) > .avatar ~ .list-item__spacer {
    width: 4px;
  }
  .list-item__content {
    grid-area: content;
    align-self: center;
    min-width: 40px;
    overflow: hidden;
  }

  .list-item-title {
    overflow: hidden;
    padding: 0;
    font-size: 1rem;
    font-weight: 400;
    letter-spacing: 0.03125em;
    line-height: 1.5;
    white-space: nowrap;
    text-overflow: ellipsis;
    hyphens: auto;
    overflow-wrap: normal;
    word-break: normal;
  }
  .list-item-subtitle {
    display: -webkit-box;
    overflow: hidden;
    padding: 0;
    opacity: var(--v-medium-emphasis-opacity);
    font-size: 0.875rem;
    font-weight: 400;
    letter-spacing: 0.0178571429em;
    line-height: 1rem;
    text-overflow: ellipsis;
    overflow-wrap: break-word;
    word-break: initial;
    -webkit-box-orient: vertical;
  }
  .list-item--one-line .list-item-subtitle {
    -webkit-line-clamp: 1;
  }
  .list-item--two-line .list-item-subtitle {
    -webkit-line-clamp: 2;
  }
  .list-item--three-line .list-item-subtitle {
    -webkit-line-clamp: 3;
  }
  .list-item--nav .list-item-title {
    font-size: 0.8125rem;
    font-weight: 500;
    letter-spacing: normal;
    line-height: 1rem;
  }
  .list-item--nav .list-item-subtitle {
    font-size: 0.75rem;
  }

  .list-item--density-default {
    min-height: 40px;
  }
  .list-item--density-default.list-item--one-line {
    min-height: 48px;
  }
  .list-item--density-default.list-item--two-line {
    min-height: 64px;
    padding-block: 12px;
  }
  .list-item--density-default.list-item--three-line {
    min-height: 88px;
    padding-block: 16px;
  }
  .list-item--density-compact {
    min-height: 32px;
  }
  .list-item--density-compact.list-item--one-line {
    min-height: 40px;
  }
  .list-item--density-compact.list-item--two-line {
    min-height: 56px;
    padding-block: 4px;
  }
  .list-item--density-compact.list-item--three-line {
    min-height: 80px;
    padding-block: 8px;
  }
  .list-item--three-line :is(.list-item__prepend, .list-item__append) {
    align-self: start;
  }
  .list-item--nav {
    padding-inline: 8px;
  }

  @media (forced-colors: active) {
    .list-item--active {
      outline: 2px solid highlight;
    }
  }
}
</style>
