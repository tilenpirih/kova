<script setup lang="ts">
import type { ValidationRule } from 'vuetify'
import { mdiClockOutline } from '@mdi/js'

// From TIM: v-model as 'HH:mm' (24 h), '' while empty or not a time. Typed text is read loosely ("930", "9.30", "9" →
// 09:30, 09:00) and tidied on blur; the clock icon opens v-time-picker (12 or 24 hours, as the user chose). Labs'
// v-time-input drops a bare hour and turns "2500" into 23:00 without a word, so this stays until it doesn't.
const { rules = [] } = defineProps<{ rules?: ValidationRule[] }>()
const model = defineModel<string>({ default: '' })
const dates = useDates()

function parse(text: string) {
  const m = /^(\d{1,2})(?:[:.h ]?(\d{2}))?$/.exec(text.trim())
  const [h, min] = [Number(m?.[1]), Number(m?.[2] ?? 0)]
  return m && h < 24 && min < 60 ? `${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}` : null
}

const text = ref(model.value)
// Only a value set from outside replaces the text: typing "10:" on the way to "10:00" empties the model for a moment,
// and writing that back would clear the field at the colon.
watch(model, v => v !== (parse(text.value) ?? '') && (text.value = v))
function input(v: string) {
  text.value = v
  model.value = parse(v) ?? ''
}
const valid = () => !text.value || !!parse(text.value) || 'Enter a time like 09:30'
const menu = ref(false)
</script>

<template>
  <v-text-field :model-value="text" placeholder="hh:mm" inputmode="numeric" :rules="[valid, ...rules]" @update:model-value="input" @blur="text = model || text">
    <template #append-inner>
      <v-menu v-model="menu" :close-on-content-click="false" location="bottom end">
        <template #activator="{ props }">
          <v-icon v-bind="props" :icon="mdiClockOutline" aria-label="Pick a time" role="button" />
        </template>
        <v-time-picker
          :model-value="model || null" :format="dates.timeFormat === 'HH:mm' ? '24hr' : 'ampm'" hide-title
          @update:model-value="input($event ?? '')" @update:minute="menu = false"
        />
      </v-menu>
    </template>
  </v-text-field>
</template>
