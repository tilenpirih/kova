<script setup lang="ts">
import type { Density } from '~/utils/ui'

// Vuetify's VTextarea on <app-field>: `rows` high, growing with its text when auto-grow. Attributes and listeners go on
// the <textarea>, class and style on the field.
defineOptions({ inheritAttrs: false })
const props = withDefaults(defineProps<{
  label?: string
  placeholder?: string
  hint?: string
  persistentHint?: boolean
  hideDetails?: boolean | 'auto'
  density?: Density
  variant?: 'outlined' | 'plain'
  rows?: number | string
  autoGrow?: boolean
  autofocus?: boolean
  disabled?: boolean
}>(), { rows: 5, hideDetails: false })
const model = defineModel<string | null>()

const attrs = useAttrs()
const rootAttrs = computed(() => ({ class: attrs.class, style: attrs.style }))
const inputAttrs = computed(() => Object.fromEntries(Object.entries(attrs).filter(([key]) => key !== 'class' && key !== 'style')))
const id = `input-${useId()}`

const textarea = ref<HTMLTextAreaElement>()
function grow() {
  const el = textarea.value
  if (!props.autoGrow || !el)
    return
  el.style.height = 'auto'
  el.style.height = `${el.scrollHeight}px`
}
watch(model, () => nextTick(grow))
onMounted(() => {
  grow()
  if (props.autofocus)
    textarea.value?.focus()
})
defineExpose({ focus: () => textarea.value?.focus(), textarea })
</script>

<template>
  <app-field v-bind="rootAttrs" :id :label :hint :persistent-hint :hide-details :density :variant :disabled :dirty="!!model" :center-affix="false" class="textarea">
    <template #default="{ describedby }">
      <textarea
        :id
        ref="textarea"
        v-model="model"
        :autofocus
        class="field__input"
        :class="{ 'textarea--auto-grow': autoGrow }"
        :rows
        :placeholder
        :disabled
        :aria-describedby="describedby"
        v-bind="inputAttrs"
      />
    </template>
  </app-field>
</template>

<style>
@layer components {
  .textarea .field__input {
    display: block;
    flex: 1 1 auto;
    resize: none;
  }
  .textarea--auto-grow {
    overflow-y: hidden;
  }
}
</style>
