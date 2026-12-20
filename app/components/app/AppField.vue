<script setup lang="ts">
import type { Density } from '~/utils/ui'
import { mdiCloseCircle } from '@mdi/js'

// Vuetify's VInput and VField: the chrome around every text field, select and textarea in the app. Outlined (a notched
// outline the label floats into) or plain; an outer and inner icons, prefix and suffix, a clear button; the hint or
// the errors and a counter underneath, unless hide-details. The control goes in the default slot, given the id the
// label points to and the messages' id; it reports what's in it through `dirty`.
const props = withDefaults(defineProps<{
  id: string
  label?: string
  dirty?: boolean
  /** The label stays floated though empty (a placeholder or chips show). */
  persistentLabel?: boolean
  hint?: string
  persistentHint?: boolean
  errors?: string[]
  hideDetails?: boolean | 'auto'
  counter?: string
  density?: Density
  variant?: 'outlined' | 'plain'
  prependIcon?: string
  prependInnerIcon?: string
  appendInnerIcon?: string
  prefix?: string
  suffix?: string
  clearable?: boolean
  disabled?: boolean
  /** Icons in the middle of the field's height, not its first line (off for textareas). */
  centerAffix?: boolean
  /** Attributes for the field itself, the box with the outline (a select anchors its list to it). */
  fieldAttrs?: Record<string, unknown>
}>(), { density: 'default', variant: 'outlined', centerAffix: true, hideDetails: false })
const emit = defineEmits<{ 'click:clear': [] }>()

const focused = ref(false)
const active = computed(() => focused.value || props.dirty || props.persistentLabel)
const error = computed(() => !!props.errors?.length)
const messages = computed(() => error.value ? props.errors! : props.hint && (focused.value || props.persistentHint) ? [props.hint] : [])
const details = computed(() => props.hideDetails === true ? false : props.hideDetails === 'auto' ? messages.value.length > 0 || !!props.counter : true)
const messagesId = computed(() => `${props.id}-messages`)

const root = ref<HTMLElement>()
function onFocusout(e: FocusEvent) {
  if (!root.value?.contains(e.relatedTarget as Node | null))
    focused.value = false
}
// A press on the field's frame focuses its control, as Vuetify's.
function onMousedown(e: MouseEvent) {
  const control = root.value?.querySelector<HTMLElement>('input, textarea')
  if (control && !(e.target as HTMLElement).closest('input, textarea, button, a') && document.activeElement !== control) {
    e.preventDefault()
    control.focus()
  }
}
function clear() {
  emit('click:clear')
  root.value?.querySelector<HTMLElement>('input, textarea')?.focus()
}
defineExpose({ focused })
</script>

<template>
  <div
    ref="root"
    class="input"
    :class="[`input--density-${density}`, { 'input--error': error, 'input--disabled': disabled, 'input--plain': variant === 'plain' }]"
    @focusin="focused = true"
    @focusout="onFocusout"
  >
    <div v-if="prependIcon" class="input__prepend">
      <app-icon :icon="prependIcon" />
    </div>
    <div
      class="field"
      :class="[`field--${variant}`, {
        'field--active': active,
        'field--focused': focused,
        'field--dirty': dirty,
        'field--error': error,
        'field--disabled': disabled,
        'field--center-affix': centerAffix,
        'field--prepended': prependInnerIcon || $slots['prepend-inner'],
        'field--appended': appendInnerIcon || $slots['append-inner'] || clearable,
        'field--no-label': !label,
      }]"
      v-bind="fieldAttrs"
      @mousedown="onMousedown"
    >
      <div v-if="prependInnerIcon || $slots['prepend-inner']" class="field__prepend-inner">
        <slot name="prepend-inner">
          <app-icon v-if="prependInnerIcon" :icon="prependInnerIcon" />
        </slot>
      </div>
      <div class="field__field">
        <label v-if="label" class="field-label" :for="id">{{ label }}</label>
        <span v-if="prefix" class="field__prefix">{{ prefix }}</span>
        <slot :id="id" :describedby="details ? messagesId : undefined" />
        <span v-if="suffix" class="field__suffix">{{ suffix }}</span>
      </div>
      <div v-if="clearable && dirty && !disabled" class="field__clearable">
        <button type="button" class="field__clear" tabindex="-1" :aria-label="t('Clear')" @click="clear">
          <app-icon :icon="mdiCloseCircle" />
        </button>
      </div>
      <div v-if="appendInnerIcon || $slots['append-inner']" class="field__append-inner">
        <slot name="append-inner">
          <app-icon v-if="appendInnerIcon" :icon="appendInnerIcon" />
        </slot>
      </div>
      <div v-if="variant === 'outlined'" class="field__outline">
        <div class="field__outline-start" />
        <div v-if="label" class="field__outline-notch">
          <span class="field-label field-label--floating" aria-hidden="true">{{ label }}</span>
        </div>
        <div class="field__outline-end" />
      </div>
    </div>
    <div v-if="details" class="input__details">
      <div :id="messagesId" class="input__messages" role="alert" aria-live="polite">
        <div v-for="message in messages" :key="message" class="input__message">
          {{ message }}
        </div>
      </div>
      <div v-if="counter" class="input__counter">
        {{ counter }}
      </div>
    </div>
  </div>
</template>

<style>
@layer components {
  .input {
    --input-height: 56px;
    --input-padding-top: 16px;
    display: grid;
    flex: 1 1 auto;
    grid-template-areas: 'prepend control' 'a messages';
    grid-template-columns: max-content minmax(0, 1fr);
    grid-template-rows: 1fr auto;
    font-size: 1rem;
    font-weight: 400;
    line-height: 1.5;
  }
  .input--density-comfortable {
    --input-height: 48px;
    --input-padding-top: 12px;
  }
  .input--density-compact {
    --input-height: 40px;
    --input-padding-top: 8px;
  }
  .input--disabled {
    pointer-events: none;
  }
  .input__prepend {
    display: flex;
    grid-area: prepend;
    align-items: center;
    margin-inline-end: 16px;
  }
  .input__prepend > .icon {
    font-size: 24px;
    opacity: var(--v-medium-emphasis-opacity);
  }
  .input--disabled :is(.input__prepend, .input__details) {
    opacity: var(--v-disabled-opacity);
  }
  .input__details {
    display: flex;
    grid-area: messages;
    align-items: flex-end;
    justify-content: space-between;
    min-height: 22px;
    padding: 6px 16px 0;
    overflow: hidden;
    font-size: 0.75rem;
    font-weight: 400;
    letter-spacing: 0.0333333333em;
    line-height: normal;
  }
  .input--plain .input__details {
    padding-inline: 0;
  }
  .input__messages {
    position: relative;
    flex: 1 1 auto;
    min-width: 1px;
    min-height: 14px;
    font-size: 12px;
    opacity: var(--v-medium-emphasis-opacity);
  }
  .input--error .input__messages {
    color: rgb(var(--v-theme-error));
    opacity: 1;
  }
  .input__message {
    line-height: 12px;
    overflow-wrap: break-word;
    hyphens: auto;
  }
  .input__counter {
    flex: 0 1 auto;
    font-size: 12px;
    white-space: nowrap;
    opacity: var(--v-medium-emphasis-opacity);
  }

  .field {
    --field-padding-start: 16px;
    --field-padding-end: 16px;
    --field-padding-top: 0px;
    --field-padding-bottom: 16px;
    --field-input-padding-top: calc(var(--field-padding-top) + var(--input-padding-top));
    position: relative;
    display: grid;
    flex: 1 0;
    grid-area: control;
    grid-template-areas: 'prepend-inner field clear append-inner';
    grid-template-columns: min-content minmax(0, 1fr) min-content min-content;
    max-width: 100%;
    border-radius: 4px;
    font-size: 16px;
    letter-spacing: 0.009375em;
    cursor: text;
  }
  .input--density-comfortable .field {
    --field-padding-bottom: 12px;
  }
  .input--density-compact .field {
    --field-padding-bottom: 8px;
  }
  .field--plain {
    --field-padding-start: 0px;
    --field-padding-end: 0px;
    --field-padding-top: 4px;
    --field-padding-bottom: 4px;
    --input-height: 48px;
    padding: 0;
    border-radius: 0;
  }
  .input--density-comfortable .field--plain {
    --field-padding-top: 2px;
    --field-padding-bottom: 0px;
    --input-height: 40px;
  }
  .input--density-compact .field--plain {
    --field-padding-top: 0px;
    --field-padding-bottom: 0px;
    --input-height: 32px;
  }
  .field--disabled {
    opacity: var(--v-disabled-opacity);
    pointer-events: none;
  }
  .field--prepended {
    --field-padding-start: 6px;
    padding-inline-start: 12px;
  }
  .field--appended {
    --field-padding-end: 6px;
    padding-inline-end: 12px;
  }
  .field--plain:is(.field--prepended, .field--appended) {
    padding-inline: 0;
  }

  .field__field {
    position: relative;
    display: flex;
    flex: 1 0;
    grid-area: field;
    align-items: flex-start;
  }
  .field__input {
    position: relative;
    display: flex;
    flex: 1;
    flex-wrap: wrap;
    align-items: center;
    column-gap: 2px;
    row-gap: 8px;
    width: 100%;
    min-width: 0;
    min-height: max(var(--input-height), 1.5rem + var(--field-input-padding-top) + var(--field-padding-bottom));
    margin: 0;
    padding: var(--field-input-padding-top) var(--field-padding-end) var(--field-padding-bottom)
      var(--field-padding-start);
    border: 0;
    background: transparent;
    /* Vuetify's: the colour of what holds the field (the page's or a card's) made opaque, then at high emphasis. */
    color: rgb(from currentColor r g b / 1);
    opacity: var(--v-high-emphasis-opacity);
    font: inherit;
    letter-spacing: 0.009375em;
    outline: none;
  }
  .input--density-comfortable .field__input {
    row-gap: 6px;
  }
  .input--density-compact .field__input {
    row-gap: 4px;
  }
  .field__input::placeholder,
  .field__input input::placeholder {
    color: currentColor;
    opacity: var(--v-disabled-opacity);
  }
  .field:not(.field--no-label, .field--active) .field__input::placeholder,
  .field:not(.field--no-label, .field--active) .field__input input::placeholder {
    opacity: 0;
  }
  .field__input input {
    flex: 1;
    min-width: 0;
    padding: 0;
    border: 0;
    background: transparent;
    color: inherit;
    font: inherit;
    letter-spacing: inherit;
    outline: none;
  }

  .field__prepend-inner,
  .field__append-inner,
  .field__clearable {
    display: flex;
    align-items: flex-start;
    padding-top: var(--input-padding-top);
  }
  .field--center-affix :is(.field__prepend-inner, .field__append-inner, .field__clearable) {
    align-items: center;
    padding-top: 0;
  }
  .field--plain :is(.field__prepend-inner, .field__append-inner, .field__clearable) {
    align-items: flex-start;
    padding-top: var(--field-input-padding-top);
    padding-bottom: var(--field-padding-bottom);
  }
  .field__prepend-inner {
    grid-area: prepend-inner;
  }
  .field__append-inner {
    grid-area: append-inner;
  }
  .field__clearable {
    grid-area: clear;
    margin-inline: 4px;
    overflow: hidden;
    opacity: 0;
    transition: opacity 0.15s cubic-bezier(0.4, 0, 0.2, 1);
  }
  .field--focused .field__clearable,
  .field:hover .field__clearable {
    opacity: 1;
  }
  @media (hover: none) {
    .field__clearable {
      opacity: 1;
    }
  }
  .field__clear {
    display: flex;
    padding: 0;
    border: 0;
    background: none;
    color: inherit;
    cursor: pointer;
  }
  /* Direct children, as Vuetify's: a button inside (a number input's steppers) sizes its own icon. */
  :is(.field__prepend-inner, .field__append-inner, .field__clearable) > .icon {
    font-size: 24px;
    opacity: var(--v-medium-emphasis-opacity);
  }
  .field--error:not(.field--disabled) :is(.field__prepend-inner, .field__append-inner, .field__clearable) > .icon {
    color: rgb(var(--v-theme-error));
    opacity: 1;
  }

  .field__prefix,
  .field__suffix {
    display: flex;
    align-items: center;
    min-height: max(var(--input-height), 1.5rem + var(--field-input-padding-top) + var(--field-padding-bottom));
    padding-top: var(--field-input-padding-top);
    padding-bottom: var(--field-padding-bottom);
    color: color-mix(
      in srgb,
      rgb(var(--v-theme-on-surface)) calc(var(--v-medium-emphasis-opacity) * 100%),
      transparent
    );
    white-space: nowrap;
    cursor: default;
    opacity: 0;
    transition: opacity 0.15s;
  }
  .field__prefix {
    padding-inline-start: var(--field-padding-start);
  }
  .field__suffix {
    padding-inline-end: var(--field-padding-end);
  }
  .field--active :is(.field__prefix, .field__suffix) {
    opacity: 1;
  }
  .field:has(.field__prefix) .field__input {
    padding-inline-start: 0;
  }
  .field:has(.field__suffix) .field__input {
    padding-inline-end: 0;
  }

  /* The label: inside the field while it's empty, then up in the outline's notch (a second copy, which sizes it). */
  .field-label {
    position: absolute;
    top: var(--input-padding-top);
    z-index: 1;
    display: block;
    max-width: calc(100% - var(--field-padding-start) - var(--field-padding-end));
    margin-inline: var(--field-padding-start) var(--field-padding-end);
    overflow: hidden;
    color: currentColor;
    font-size: 1rem;
    letter-spacing: 0.009375em;
    white-space: nowrap;
    text-overflow: ellipsis;
    opacity: var(--v-medium-emphasis-opacity);
    pointer-events: none;
    contain: layout paint;
  }
  .field--center-affix .field-label {
    top: 50%;
    transform: translateY(-50%);
  }
  /* Clipped, not hidden: it stays the input's name for screen readers (the floating copy is aria-hidden). */
  .field--active .field-label:not(.field-label--floating) {
    clip-path: inset(50%);
  }
  .field-label--floating {
    position: static;
    display: none;
    max-width: 100%;
    margin: 0 4px;
    font-size: 0.75em;
    transform: translateY(-50%);
    transform-origin: center;
  }
  .field--center-affix .field-label--floating {
    transform: translateY(-50%);
  }
  .field--active .field-label--floating {
    display: block;
  }
  .field--focused .field-label,
  .field--error .field-label {
    opacity: 1;
  }
  /* The app's fields are color="primary" (vuetify.config.ts defaults before): the label and outline while focused. */
  .field--focused :is(.field-label, .field__outline) {
    color: rgb(var(--v-theme-primary));
  }
  .field--error:not(.field--disabled) .field-label {
    color: rgb(var(--v-theme-error));
  }
  @media (prefers-reduced-motion: no-preference) {
    .field-label--floating {
      transition:
        font-size 0.15s cubic-bezier(0.4, 0, 0.2, 1),
        transform 0.15s cubic-bezier(0.4, 0, 0.2, 1);
    }
    /* Up from where the label sat, as the field is focused (not when it loads filled in). */
    @starting-style {
      .field--focused .field-label--floating {
        font-size: 1em;
        transform: translateY(calc(var(--input-height) / 2 - 50%));
      }
    }
  }

  .field__outline {
    --field-border-width: 1px;
    --field-border-opacity: 0.38;
    position: absolute;
    inset: 0;
    display: flex;
    align-items: stretch;
    border-radius: inherit;
    pointer-events: none;
    contain: layout;
  }
  @media (hover: hover) {
    .field:hover .field__outline {
      --field-border-opacity: var(--v-high-emphasis-opacity);
    }
  }
  .field--focused .field__outline,
  .field--error .field__outline {
    --field-border-opacity: 1;
  }
  .field--focused .field__outline {
    --field-border-width: 2px;
  }
  .field--error:not(.field--disabled) .field__outline {
    color: rgb(var(--v-theme-error));
  }
  .field__outline-start,
  .field__outline-notch::before,
  .field__outline-notch::after,
  .field__outline-end {
    border: 0 solid currentColor;
    opacity: var(--field-border-opacity);
  }
  @media (prefers-reduced-motion: no-preference) {
    .field__outline-start,
    .field__outline-notch::before,
    .field__outline-notch::after,
    .field__outline-end {
      transition: opacity 250ms cubic-bezier(0.4, 0, 0.2, 1);
    }
  }
  .field__outline-start {
    flex: 0 0 12px;
    border-width: var(--field-border-width) 0 var(--field-border-width) var(--field-border-width);
    border-start-start-radius: inherit;
    border-end-start-radius: inherit;
  }
  .field__outline-notch {
    position: relative;
    flex: none;
    max-width: calc(100% - 24px);
  }
  .field__outline-notch::before,
  .field__outline-notch::after {
    content: '';
    position: absolute;
    inset: 0;
  }
  .field__outline-notch::before {
    border-top-width: var(--field-border-width);
  }
  .field__outline-notch::after {
    border-bottom-width: var(--field-border-width);
  }
  .field--active .field__outline-notch::before {
    opacity: 0;
  }
  .field__outline-end {
    flex: 1;
    border-width: var(--field-border-width) var(--field-border-width) var(--field-border-width) 0;
    border-start-end-radius: inherit;
    border-end-end-radius: inherit;
  }
}
</style>
