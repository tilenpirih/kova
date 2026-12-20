<script setup lang="ts">
import type { RouteLocationRaw } from 'vue-router'
import type { Density } from '~/utils/ui'
import { useButtonGroup } from '@vuetify/v0'
import { RouterLink } from 'vue-router'
import { BTN_GROUP } from '~/utils/ui'

// Vuetify's VBtn, its look and the props this app uses: variants, sizes, densities, icons, loading, the hover and focus
// layers and the ripple. A link with `to` (active, as Vuetify's, while its route is) or `href`, otherwise a button.
// Inside <app-btn-toggle> a button with a `value` is one of vuetify0's ButtonGroup items.
const props = withDefaults(defineProps<{
  to?: RouteLocationRaw
  href?: string
  text?: string | number
  variant?: 'elevated' | 'flat' | 'tonal' | 'outlined' | 'text' | 'plain'
  size?: 'x-small' | 'small' | 'default' | 'large'
  density?: Density
  /** A theme colour: the background of `elevated` and `flat`, the text of the others. */
  color?: string
  /** An @mdi/js path, and the button shows only it (give it an aria-label); `true` for a round button around the slot. */
  icon?: boolean | string
  prependIcon?: string
  appendIcon?: string
  loading?: boolean
  disabled?: boolean
  block?: boolean
  stacked?: boolean
  slim?: boolean
  active?: boolean
  value?: unknown
  tag?: string
  width?: string | number
  minWidth?: string | number
}>(), { size: 'default', active: undefined, icon: undefined, value: undefined })

const group = inject(BTN_GROUP, null)
// vuetify0's selection: the toggle's ButtonGroup holds which value is picked.
const ticket = group?.toggle && props.value !== undefined
  ? useButtonGroup('v0:button:group').register({ value: props.value, disabled: () => props.disabled })
  : undefined
onBeforeUnmount(() => ticket?.unregister())
const selected = computed(() => !!ticket && toValue(ticket.isSelected))

const variant = computed(() => props.variant ?? group?.variant() ?? 'elevated')
const density = computed(() => props.density ?? group?.density() ?? 'default')
// In a toggle only the picked button takes the colour, as Vuetify's.
const color = computed(() => props.color ?? (!group?.toggle || selected.value ? group?.color() : undefined))
const active = computed(() => props.active ?? (selected.value || undefined))
const iconOnly = computed(() => !!props.icon)
const style = computed(() => ({ ...colorVars(color.value), width: unit(props.width), minWidth: unit(props.minWidth) }))
// RouterLink, as Vuetify's `to`: NuxtLink would watch every link and fetch its page's code as it scrolls into view
// (190 KB of tree and diff code on /explore).
const tag = computed(() => props.to ? RouterLink : props.href ? 'a' : props.tag ?? 'button')

function onClick() {
  if (ticket && !props.disabled)
    ticket.toggle()
}
</script>

<template>
  <component
    :is="tag"
    v-bind="to ? { to } : { href }"
    :type="to || href || (tag !== 'button') ? undefined : 'button'"
    :disabled="disabled && !to && !href ? true : undefined"
    :aria-busy="loading || undefined"
    :aria-pressed="ticket && !to && !href ? selected : undefined"
    :tabindex="loading ? -1 : undefined"
    class="btn"
    :class="[`btn--${variant}`, `btn--size-${size}`, `btn--density-${density}`, {
      'btn--icon': iconOnly,
      'btn--block': block,
      'btn--disabled': disabled,
      'btn--loading': loading,
      'btn--stacked': stacked,
      'btn--slim': slim,
      'btn--active': active,
      'btn--inactive': active === false,
      'btn--raised': variant === 'elevated' && !disabled,
      'btn--colored': color,
    }]"
    :style="style"
    @click="onClick"
    @pointerdown="!disabled && !loading && ripple($event, iconOnly)"
  >
    <span v-if="!iconOnly && (prependIcon || $slots.prepend)" class="btn__prepend">
      <slot name="prepend"><app-icon :icon="prependIcon!" /></slot>
    </span>
    <span class="btn__content">
      <slot><app-icon v-if="typeof icon === 'string'" :icon="icon" />{{ iconOnly ? '' : text }}</slot>
    </span>
    <span v-if="!iconOnly && (appendIcon || $slots.append)" class="btn__append">
      <slot name="append"><app-icon :icon="appendIcon!" /></slot>
    </span>
    <span v-if="loading" class="btn__loader"><app-progress-circular indeterminate :size="21" :width="2" /></span>
  </component>
</template>

<style>
@layer components {
  .btn {
    position: relative;
    display: inline-flex;
    flex-shrink: 0;
    flex-direction: row;
    align-items: center;
    justify-content: center;
    max-width: 100%;
    height: calc(var(--btn-height) + var(--btn-density));
    min-width: var(--btn-min-width);
    padding: 0 var(--btn-padding);
    overflow: hidden;
    border: 0 solid rgba(var(--v-border-color), var(--v-border-opacity));
    border-radius: 4px;
    outline: none;
    font-size: var(--btn-size);
    font-weight: 500;
    letter-spacing: 0.0071428571em;
    text-indent: 0.0071428571em;
    line-height: normal;
    text-decoration: none;
    text-transform: none;
    vertical-align: middle;
    user-select: none;
    background: transparent;
    color: inherit;
    transition-property: box-shadow, transform, opacity, background, border-radius, color;
    transition-duration: 0.28s;
    transition-timing-function: cubic-bezier(0.4, 0, 0.2, 1);
    --btn-density: 0px;
  }
  .btn--size-x-small {
    --btn-size: 0.625rem;
    --btn-height: 20px;
    --btn-min-width: 36px;
    --btn-padding: 8px;
  }
  .btn--size-small {
    --btn-size: 0.75rem;
    --btn-height: 28px;
    --btn-min-width: 50px;
    --btn-padding: 12px;
  }
  .btn--size-default {
    --btn-size: 0.875rem;
    --btn-height: 36px;
    --btn-min-width: 64px;
    --btn-padding: 16px;
  }
  .btn--size-large {
    --btn-size: 1rem;
    --btn-height: 44px;
    --btn-min-width: 78px;
    --btn-padding: 20px;
  }
  .btn--density-comfortable {
    --btn-density: -8px;
  }
  .btn--density-compact {
    --btn-density: -12px;
  }

  /* Variants: elevated and flat fill with the colour (else the surface), the others take it as their text. */
  .btn--elevated,
  .btn--flat {
    background: rgb(var(--v-theme-surface));
    color: color-mix(in srgb, rgb(var(--v-theme-on-surface)) calc(var(--v-high-emphasis-opacity) * 100%), transparent);
  }
  :is(.btn--elevated, .btn--flat).btn--colored {
    --v-theme-overlay-multiplier: var(--c-overlay);
    background: rgb(var(--c));
    color: rgb(var(--on-c));
  }
  :is(.btn--text, .btn--tonal, .btn--outlined, .btn--plain).btn--colored {
    color: rgb(var(--c));
  }
  .btn--raised {
    box-shadow:
      0 1px 2px 0 rgba(var(--v-shadow-color), 0.3),
      0 1px 3px 1px rgba(var(--v-shadow-color), 0.15);
  }
  .btn--raised:is(:hover, :focus) {
    box-shadow:
      0 1px 2px 0 rgba(var(--v-shadow-color), 0.3),
      0 2px 6px 2px rgba(var(--v-shadow-color), 0.15);
  }
  .btn--raised:active {
    box-shadow:
      0 1px 2px 0 rgba(var(--v-shadow-color), 0.3),
      0 1px 3px 1px rgba(var(--v-shadow-color), 0.15);
  }
  .btn--outlined {
    border: thin solid currentColor;
  }
  .btn--plain {
    opacity: 0.62;
  }
  .btn--plain:is(:hover, :focus) {
    opacity: 1;
  }

  /* Icon only: round, its icon 1.5× the text (24px at the default size). */
  .btn--icon {
    width: calc(var(--btn-height) + 12px + var(--btn-icon-density, 0px));
    height: calc(var(--btn-height) + 12px + var(--btn-icon-density, 0px));
    min-width: 0;
    padding: 0;
    border-radius: 50%;
  }
  .btn--icon.btn--size-default {
    --btn-size: 1rem;
  }
  .btn--icon.btn--density-comfortable {
    --btn-icon-density: -12px;
    --btn-density: 0px;
  }
  .btn--icon.btn--density-compact {
    --btn-icon-density: -20px;
    --btn-density: 0px;
  }

  .btn--block {
    display: flex;
    flex: 1 0 auto;
    min-width: 100%;
  }
  .btn--slim {
    padding: 0 8px;
  }
  .btn--disabled {
    pointer-events: none;
    opacity: 0.26;
  }
  .btn--disabled:is(.btn--elevated, .btn--flat) {
    opacity: 1;
    box-shadow: none;
  }
  .btn--disabled:is(.btn--flat, .btn--elevated):not(.btn--colored) {
    background: rgb(var(--v-theme-surface));
    color: color-mix(in srgb, rgb(var(--v-theme-on-surface)) 26%, transparent);
  }
  .btn--loading {
    pointer-events: none;
  }
  .btn--loading > :not(.btn__loader) {
    opacity: 0;
  }

  /* Label under the icon (the phone's bottom navigation). */
  .btn--stacked {
    flex-direction: column;
    gap: 4px;
  }
  .btn--stacked.btn--size-default {
    --btn-height: 72px;
    --btn-min-width: 72px;
  }
  .btn--stacked .btn__content {
    flex-direction: column;
    line-height: 1.25;
    white-space: normal;
  }
  .btn--stacked :is(.btn__prepend, .btn__append) {
    margin-inline: 0;
  }

  .btn__content,
  .btn__prepend,
  .btn__append {
    display: flex;
    align-items: center;
    transition:
      transform,
      opacity 0.2s cubic-bezier(0.4, 0, 0.2, 1);
  }
  .btn__content {
    justify-content: center;
    white-space: nowrap;
  }
  .btn__prepend {
    margin-inline: calc(var(--btn-height) / -9) calc(var(--btn-height) / 4.5);
  }
  .btn__append {
    margin-inline: calc(var(--btn-height) / 4.5) calc(var(--btn-height) / -9);
  }
  .btn--slim .btn__prepend {
    margin-inline-start: 0;
  }
  .btn--slim .btn__append {
    margin-inline-end: 0;
  }
  .btn .icon {
    --icon-multiplier: 0.8571428571;
  }
  .btn--icon .icon {
    --icon-multiplier: 1;
  }
  .btn--stacked .icon {
    --icon-multiplier: 1.1428571429;
  }
  .btn__loader {
    position: absolute;
    inset: 0;
    display: flex;
    align-items: center;
    justify-content: center;
  }
  .btn__loader > .progress-circular {
    width: 1.5em;
    height: 1.5em;
  }

  /* The state layer (hover, focus, active) in the text's colour, and the focus ring. */
  .btn::before,
  .btn::after {
    content: '';
    position: absolute;
    inset: 0;
    border-radius: inherit;
    opacity: 0;
    pointer-events: none;
  }
  .btn::before {
    background: currentColor;
    transition: opacity 0.28s cubic-bezier(0.4, 0, 0.2, 1);
  }
  .btn::after {
    border: 2px solid currentColor;
    transition: opacity 0.2s ease-in-out;
  }
  .btn--plain::before {
    display: none;
  }
  .btn:hover::before {
    opacity: calc(var(--v-hover-opacity) * var(--v-theme-overlay-multiplier));
  }
  .btn:focus-visible::before {
    opacity: calc(var(--v-focus-opacity) * var(--v-theme-overlay-multiplier));
  }
  .btn:focus-visible::after {
    opacity: 0.25;
  }
  /* Tonal's tint in the focus ring's layer: over the content, as Vuetify's underlay was (a key cap inside is tinted too). */
  .btn--tonal::after {
    opacity: 1;
    background: color-mix(in srgb, currentColor calc(var(--v-activated-opacity) * 100%), transparent);
    border-color: transparent;
  }
  .btn--tonal:focus-visible::after {
    opacity: 1;
    border-color: color-mix(in srgb, currentColor 25%, transparent);
  }
  :is(
    .btn--active,
    .router-link-active.btn:not(.btn--inactive),
    .btn[aria-haspopup='menu'][aria-expanded='true']
  )::before {
    opacity: calc(var(--v-activated-opacity) * var(--v-theme-overlay-multiplier));
  }
  :is(
      .btn--active,
      .router-link-active.btn:not(.btn--inactive),
      .btn[aria-haspopup='menu'][aria-expanded='true']
    ):hover::before {
    opacity: calc((var(--v-activated-opacity) + var(--v-hover-opacity)) * var(--v-theme-overlay-multiplier));
  }
  :is(
      .btn--active,
      .router-link-active.btn:not(.btn--inactive),
      .btn[aria-haspopup='menu'][aria-expanded='true']
    ):focus-visible::before {
    opacity: calc((var(--v-activated-opacity) + var(--v-focus-opacity)) * var(--v-theme-overlay-multiplier));
  }
  .btn--disabled:is(.btn--elevated, .btn--flat)::before {
    opacity: 0.4615384615;
  }

  /* A button that is only its icon on phones, where a toolbar has no room for its words (give it an aria-label). */
  @media (max-width: 599.98px) {
    .btn.icon-on-phone {
      min-width: 0;
      padding-inline: 10px;
    }
    .btn.icon-on-phone .btn__content {
      display: none;
    }
    .btn.icon-on-phone .btn__prepend {
      margin-inline: 0;
    }
  }

  @media (forced-colors: active) {
    .btn:not(.btn--text, .btn--plain) {
      border: thin solid;
    }
    .btn:focus-visible {
      outline: 2px solid;
      outline-offset: 2px;
    }
  }
}
</style>
