<script setup lang="ts">
import type { Density } from '~/utils/ui'
import { mdiCheckboxBlankOutline, mdiCheckboxMarked, mdiMenuDown } from '@mdi/js'
import { usePopover } from '@vuetify/v0'
import { LIST } from '~/utils/ui'

// Vuetify's VSelect, and with `autocomplete` its VAutocomplete (type to filter) or with `combobox` its VCombobox (type
// anything): on <app-field>, its list in a popover (vuetify0's usePopover: anchor positioning, the top layer). Items are
// strings or objects (item-title, item-value, item-props as Vuetify's); the slots get the raw item as `item`, and #item
// its list item's `props`. The <input> keeps the focus and points at the highlighted option (aria-activedescendant).
defineOptions({ inheritAttrs: false })
const props = withDefaults(defineProps<{
  items?: readonly unknown[]
  itemTitle?: string | ((item: any) => unknown)
  itemValue?: string | ((item: any) => unknown)
  itemProps?: (item: any) => Record<string, unknown>
  returnObject?: boolean
  multiple?: boolean
  chips?: boolean
  closableChips?: boolean
  autocomplete?: boolean
  combobox?: boolean
  noFilter?: boolean
  hideNoData?: boolean
  label?: string
  placeholder?: string
  persistentPlaceholder?: boolean
  hint?: string
  persistentHint?: boolean
  hideDetails?: boolean | 'auto'
  density?: Density
  variant?: 'outlined' | 'plain'
  prependInnerIcon?: string
  clearable?: boolean
  disabled?: boolean
  autofocus?: boolean
  counter?: number
  rules?: ((value: any) => true | string)[]
}>(), { items: () => [], hideDetails: false })
const model = defineModel<any>()
const search = defineModel<string>('search', { default: '' })

interface Item { title: string, value: unknown, raw: any, props: Record<string, unknown> }
function read(raw: any, key: string | ((item: any) => unknown) | undefined, fallback: string) {
  return typeof key === 'function' ? key(raw) : raw?.[key ?? fallback]
}
function toItem(raw: unknown): Item {
  if (raw === null || typeof raw !== 'object')
    return { title: String(raw ?? ''), value: raw, raw, props: {} }
  const title = read(raw, props.itemTitle, 'title')
  const value = props.itemValue || 'value' in raw ? read(raw, props.itemValue, 'value') : title
  const extra = props.itemProps?.(raw) ?? {}
  return { title: String(extra.title ?? title ?? ''), value, raw, props: extra }
}
const allItems = computed(() => props.items.map(toItem))
const typed = computed(() => props.autocomplete || props.combobox)
const valueOf = (v: unknown) => props.returnObject ? toItem(v).value : v
const picked = computed<unknown[]>(() => props.multiple ? (model.value ?? []) : model.value === null || model.value === undefined || model.value === '' ? [] : [model.value])
const selections = computed(() => picked.value.map(v => {
  const value = valueOf(v)
  return allItems.value.find(item => item.value === value) ?? (props.returnObject ? toItem(v) : { title: String(v), value: v, raw: v, props: {} })
}))
const isPicked = (item: Item) => selections.value.some(s => s.value === item.value)

// Typing filters (autocomplete, combobox) until something is picked; a single autocomplete shows its pick otherwise.
const typing = ref(false)
const query = computed(() => typing.value ? search.value : '')
const shown = computed(() => {
  const q = query.value.trim().toLowerCase()
  return !q || props.noFilter ? allItems.value : allItems.value.filter(item => item.title.toLowerCase().includes(q))
})
function parts(title: string) {
  const q = query.value.trim().toLowerCase()
  const at = q ? title.toLowerCase().indexOf(q) : -1
  return at < 0 ? null : [title.slice(0, at), title.slice(at, at + q.length), title.slice(at + q.length)]
}

const open = ref(false)
const uid = useId()
const id = `input-${uid}`
const listId = `${id}-list`
const popover = usePopover({ isOpen: open, positionArea: 'bottom span-right', positionTry: 'flip-block' })
// Its list as Vuetify's: the picked items in the field's colour (primary, as every input here).
provide(LIST, { density: () => 'default', lines: () => 'one', nav: () => false, slim: () => false, color: () => 'primary' })
const menu = ref<HTMLElement>()
popover.attach(() => menu.value)
const slots = useSlots()
const canOpen = computed(() => shown.value.length > 0 || !props.hideNoData || !!slots['append-item'])
const highlighted = ref(-1)
// Shown as Vuetify's: a select opens on its picked item (Vuetify focuses it), an autocomplete or combobox marks
// nothing until the keys or typing move it.
const navigated = ref(false)
const optionId = (i: number) => `${id}-option-${i}`
watch(open, value => {
  // Typing opens it on the first match (onInput); otherwise on the picked item.
  highlighted.value = !value ? -1 : typing.value && props.autocomplete ? 0 : shown.value.findIndex(isPicked)
  navigated.value = value && (typing.value || (!props.autocomplete && !props.combobox && highlighted.value >= 0))
})
watch(shown, () => {
  if (highlighted.value >= shown.value.length)
    highlighted.value = shown.value.length - 1
})
watch(highlighted, i => nextTick(() => document.getElementById(optionId(i))?.scrollIntoView({ block: 'nearest' })))

function show() {
  if (!props.disabled && canOpen.value)
    open.value = true
}
function pick(item: Item) {
  const out = props.returnObject ? item.raw : item.value
  if (props.multiple) {
    const list = [...picked.value]
    const at = list.findIndex(v => valueOf(v) === item.value)
    if (at >= 0)
      list.splice(at, 1)
    else
      list.push(out)
    model.value = list
    search.value = ''
  }
  else {
    model.value = out
    search.value = typed.value ? item.title : ''
    open.value = false
  }
  typing.value = false
  validate()
}
function remove(item: Item) {
  model.value = picked.value.filter(v => valueOf(v) !== item.value)
  validate()
}
function clear() {
  model.value = props.multiple ? [] : null
  search.value = ''
  typing.value = false
  validate()
}
// Combobox: what's typed is the value (single), or a new chip on Enter (multiple).
function addTyped() {
  const text = search.value.trim()
  if (!text)
    return
  if (!picked.value.includes(text))
    model.value = [...picked.value, text]
  search.value = ''
  typing.value = false
  validate()
}
function onInput(e: Event) {
  search.value = (e.target as HTMLInputElement).value
  typing.value = true
  // Enter takes the first match while typing (Vuetify's auto-select-first, on in this app), not a combobox's own text.
  highlighted.value = props.autocomplete ? 0 : -1
  navigated.value = true
  if (props.combobox && !props.multiple)
    model.value = search.value || null
  show()
}
function onKeydown(e: KeyboardEvent) {
  const count = shown.value.length
  switch (e.key) {
    case 'ArrowDown':
    case 'ArrowUp':
      e.preventDefault()
      if (!open.value)
        return show()
      if (count) {
        highlighted.value = (highlighted.value + (e.key === 'ArrowDown' ? 1 : -1) + count) % count
        navigated.value = true
      }
      break
    case 'Enter':
      if (open.value && shown.value[highlighted.value]) {
        e.preventDefault()
        pick(shown.value[highlighted.value]!)
      }
      else if (props.combobox && props.multiple && search.value) {
        e.preventDefault()
        addTyped()
      }
      else if (!typed.value) {
        e.preventDefault()
        show()
      }
      break
    case ' ':
      if (!typed.value) {
        e.preventDefault()
        open.value ? (shown.value[highlighted.value] && pick(shown.value[highlighted.value]!)) : show()
      }
      break
    case 'Escape':
      if (open.value) {
        e.preventDefault()
        e.stopPropagation()
        open.value = false
      }
      break
    case 'Tab':
      open.value = false
      break
    case 'Backspace':
      if (props.multiple && typed.value && !search.value && selections.value.length)
        remove(selections.value.at(-1)!)
  }
}
// A press on the field opens the list; on a select (not one to type in) it also closes it.
function onFieldMousedown(e: MouseEvent) {
  if ((e.target as HTMLElement).closest('.chip__close, .field__clear'))
    return
  if (!open.value)
    show()
  else if (!typed.value)
    open.value = false
}
const root = ref<{ $el: HTMLElement }>()
function onFocusout(e: FocusEvent) {
  if (root.value?.$el.contains(e.relatedTarget as Node | null))
    return
  open.value = false
  if (typing.value && !props.combobox)
    search.value = props.multiple ? '' : selections.value[0]?.title ?? ''
  typing.value = false
}
// The single autocomplete's text: its pick, until typing starts.
const inputValue = computed(() => !typed.value ? '' : typing.value || props.multiple ? search.value : (props.combobox ? search.value || selections.value[0]?.title : selections.value[0]?.title) ?? '')
watch(model, () => {
  if (typed.value && !props.multiple && !typing.value)
    search.value = selections.value[0]?.title ?? ''
}, { immediate: true })

// Rules (Vuetify's): checked once the value has changed.
const touched = ref(false)
const errors = computed(() => touched.value ? (props.rules ?? []).map(rule => rule(model.value)).filter((r): r is string => r !== true) : [])
function validate() {
  touched.value = true
}

const input = ref<HTMLInputElement>()
onMounted(() => props.autofocus && input.value?.focus())
const attrs = useAttrs()
const rootAttrs = computed(() => ({ class: attrs.class, style: attrs.style, title: attrs.title }))
const inputAttrs = computed(() => Object.fromEntries(Object.entries(attrs).filter(([key]) => !['class', 'style', 'title'].includes(key))))
const counter = computed(() => props.counter ? `${picked.value.length} / ${props.counter}` : undefined)
const dirty = computed(() => selections.value.length > 0 || (typing.value && !!search.value))
</script>

<template>
  <app-field
    v-bind="rootAttrs"
    :id
    ref="root"
    :label :hint :persistent-hint :hide-details :density :variant :prepend-inner-icon :disabled :errors :counter :dirty
    :clearable="clearable"
    :persistent-label="persistentPlaceholder && !!placeholder"
    :field-attrs="{ style: popover.anchorStyles.value, onMousedown: onFieldMousedown }"
    class="select"
    :class="{ 'select--typed': typed, 'select--single': !multiple, 'select--open': open, 'select--selected': selections.length > 0, 'select--selection-slot': $slots.selection || $slots.chip }"
    @click:clear="clear"
    @focusout="onFocusout"
  >
    <template #default="{ describedby }">
      <div class="field__input">
        <template v-for="(item, i) in selections" :key="String(item.value)">
          <span v-if="!typed || multiple || $slots.selection" class="select__selection">
            <slot v-if="$slots.chip" name="chip" :item="item.raw" :index="i" :props="{ 'closable': closableChips, 'onClick:close': () => remove(item) }" />
            <app-chip v-else-if="chips" size="small" :text="item.title" :closable="closableChips" @click:close="remove(item)" />
            <slot v-else name="selection" :item="item.raw" :index="i">
              <span class="select__selection-text">{{ item.title }}<span v-if="multiple && i < selections.length - 1">,</span></span>
            </slot>
          </span>
        </template>
        <input
          :id
          ref="input"
          :autofocus
          size="1"
          :value="inputValue"
          :readonly="!typed"
          :disabled
          :placeholder="selections.length && !(typed && !multiple) ? undefined : placeholder"
          role="combobox"
          autocomplete="off"
          :aria-expanded="open"
          aria-haspopup="listbox"
          :aria-controls="listId"
          :aria-activedescendant="open && highlighted >= 0 ? optionId(highlighted) : undefined"
          :aria-invalid="errors.length > 0 || undefined"
          :aria-describedby="describedby"
          v-bind="inputAttrs"
          @input="onInput"
          @keydown="onKeydown"
        >
      </div>
      <div
        v-if="open || menu"
        :id="popover.id"
        ref="menu"
        popover="manual"
        class="select__menu"
        :style="popover.contentStyles.value"
        @mousedown.prevent
      >
        <div :id="listId" class="list" role="listbox" :aria-multiselectable="multiple || undefined" :aria-label="label ?? (inputAttrs['aria-label'] as string | undefined)">
          <app-list-item v-if="!shown.length && !hideNoData" :title="t('No data available')" />
          <template v-for="(item, i) in shown" :key="String(item.value)">
            <slot
              name="item"
              :item="item.raw"
              :index="i"
              :props="{ 'id': optionId(i), 'role': 'option', 'aria-selected': isPicked(item), 'title': item.title, ...item.props, 'active': isPicked(item), 'class': { 'list-item--highlighted': navigated && i === highlighted }, 'onClick': () => pick(item) }"
            >
              <app-list-item
                :id="optionId(i)"
                role="option"
                :aria-selected="isPicked(item)"
                :title="item.title"
                :subtitle="item.props.subtitle as string"
                :active="isPicked(item)"
                :class="{ 'list-item--highlighted': navigated && i === highlighted }"
                @click="pick(item)"
              >
                <template v-if="multiple" #prepend>
                  <app-icon :icon="isPicked(item) ? mdiCheckboxMarked : mdiCheckboxBlankOutline" class="select__check" />
                </template>
                <template v-if="parts(item.title)" #title>
                  {{ parts(item.title)![0] }}<span class="select__mask">{{ parts(item.title)![1] }}</span>{{ parts(item.title)![2] }}
                </template>
              </app-list-item>
            </slot>
          </template>
          <slot name="append-item" />
        </div>
      </div>
    </template>
    <template #append-inner>
      <app-icon v-if="!combobox || items.length" :icon="mdiMenuDown" class="select__menu-icon" />
    </template>
  </app-field>
</template>

<style>
@layer components {
  .select .field,
  .select .field__input {
    cursor: pointer;
  }
  .select--typed .field,
  .select--typed .field__input {
    cursor: text;
  }
  .select .field__input > input {
    flex: 1 1;
    min-width: 0;
  }
  .select--selected:not(.select--typed) .field__input > input {
    opacity: 0;
  }
  .select:not(.select--typed) .field__input > input {
    position: absolute;
    inset: 0;
    align-self: flex-start;
    width: 100%;
    padding-inline: inherit;
    padding-block: inherit;
    caret-color: transparent;
    pointer-events: none;
  }
  .select--typed .field--focused .field__input > input {
    min-width: 64px;
  }
  .select__selection {
    display: inline-flex;
    align-items: center;
    max-width: 100%;
    letter-spacing: inherit;
    line-height: inherit;
  }
  .select .field--dirty .select__selection {
    margin-inline-end: 2px;
  }
  .select--typed .select__selection {
    height: 1.5rem;
    max-width: calc(100% - 4px);
  }
  .select__selection > .chip {
    --chip-height: 24px;
  }
  .select__selection-text {
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
  }
  .select__menu-icon {
    margin-inline-start: 4px;
    transition: transform 0.2s cubic-bezier(0.4, 0, 0.2, 1);
  }
  .select--open .select__menu-icon {
    transform: rotate(180deg);
  }

  .select__menu {
    min-width: anchor-size(width);
    max-height: min(310px, calc(100% - 12px));
    margin: 0;
    padding: 0;
    overflow: auto;
    border: 0;
    border-radius: 4px;
    background: rgb(var(--v-theme-surface));
    color: color-mix(in srgb, rgb(var(--v-theme-on-surface)) calc(var(--v-high-emphasis-opacity) * 100%), transparent);
    box-shadow:
      0 1px 2px 0 rgba(var(--v-shadow-color), 0.3),
      0 2px 6px 2px rgba(var(--v-shadow-color), 0.15);
  }
  .select__menu .list-item--highlighted::before {
    opacity: calc(var(--v-focus-opacity) * var(--v-theme-overlay-multiplier));
  }
  .select__menu .list-item--highlighted.list-item--active::before {
    opacity: calc((var(--v-activated-opacity) + var(--v-focus-opacity)) * var(--v-theme-overlay-multiplier));
  }
  .select__menu .list-item--highlighted::after {
    opacity: calc(0.15 * var(--v-theme-overlay-multiplier));
  }
  .select__check {
    opacity: 1;
  }
  .select__mask {
    background: rgb(var(--v-theme-surface-light));
  }
}
</style>
