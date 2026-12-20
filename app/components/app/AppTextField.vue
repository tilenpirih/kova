<script setup lang="ts">
import type { Density } from '~/utils/ui'

// Vuetify's VTextField on <app-field>: class and style go on the field, every other attribute and listener (aria-label,
// autocomplete, @keyup.enter …) on the <input>, as Vuetify's.
defineOptions({ inheritAttrs: false })
const props = withDefaults(defineProps<{
  label?: string
  placeholder?: string
  persistentPlaceholder?: boolean
  hint?: string
  persistentHint?: boolean
  hideDetails?: boolean | 'auto'
  error?: boolean
  errorMessages?: string | string[]
  density?: Density
  variant?: 'outlined' | 'plain'
  type?: string
  prependIcon?: string
  prependInnerIcon?: string
  appendInnerIcon?: string
  prefix?: string
  suffix?: string
  clearable?: boolean
  readonly?: boolean
  disabled?: boolean
  autofocus?: boolean
  counter?: boolean | number
  id?: string
  /** On the field's frame (an anchor's style, a listener), for a popover beside it. */
  fieldAttrs?: Record<string, unknown>
}>(), { type: 'text', hideDetails: false })
const emit = defineEmits<{ 'click:clear': [], 'click:appendInner': [MouseEvent] }>()
const model = defineModel<string | number | null>()
const attrs = useAttrs()
const rootAttrs = computed(() => ({ class: attrs.class, style: attrs.style }))
const inputAttrs = computed(() => Object.fromEntries(Object.entries(attrs).filter(([key]) => key !== 'class' && key !== 'style')))
const uid = useId()
const id = computed(() => props.id ?? `input-${uid}`)
const errors = computed(() => [props.errorMessages ?? []].flat().filter(Boolean).concat(props.error && !props.errorMessages?.length ? [''] : []))
const length = computed(() => String(model.value ?? '').length)
const counter = computed(() => props.counter === undefined || props.counter === false ? undefined : props.counter === true ? String(length.value) : `${length.value} / ${props.counter}`)

const input = ref<HTMLInputElement>()
onMounted(() => props.autofocus && input.value?.focus())
function clear() {
  model.value = null
  emit('click:clear')
}
defineExpose({ focus: () => input.value?.focus(), blur: () => input.value?.blur(), input })
</script>

<template>
  <app-field
    v-bind="rootAttrs"
    :id :label :hint :persistent-hint :hide-details :density :variant :prepend-icon :prepend-inner-icon :prefix :suffix :clearable :disabled
    :errors :counter :field-attrs
    :dirty="model !== null && model !== undefined && model !== ''"
    :persistent-label="persistentPlaceholder && !!placeholder"
    class="text-field"
    @click:clear="clear"
  >
    <template #default="{ describedby }">
      <input
        :id
        ref="input"
        v-model="model"
        :autofocus
        size="1"
        class="field__input"
        :type
        :placeholder
        :readonly
        :disabled
        :aria-describedby="describedby"
        :aria-invalid="errors.length > 0 || undefined"
        v-bind="inputAttrs"
      >
      <slot />
    </template>
    <template v-if="appendInnerIcon || $slots['append-inner']" #append-inner>
      <slot name="append-inner">
        <app-icon :icon="appendInnerIcon!" class="cursor-pointer" @click="emit('click:appendInner', $event)" />
      </slot>
    </template>
  </app-field>
</template>
