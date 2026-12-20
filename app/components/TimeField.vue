<script setup lang="ts">
import { mdiClockOutline } from '@mdi/js'

// v-model as 'HH:mm' (24 h), '' while empty; shown in the user's 12 or 24 hours, typed as people do ('9', '930',
// '9:30 pm'): it counts on Enter or on leaving the field, and anything else puts the last time back.
// ponytail: typed only; Vuetify's VTimeInput also opened hour and minute boxes under it. Add a popover if it's missed.
defineOptions({ inheritAttrs: false })
const model = defineModel<string>({ default: '' })
const dates = useDates()

function show(time: string) {
  if (!time || dates.timeFormat === 'HH:mm')
    return time
  const [h, m] = time.split(':').map(Number) as [number, number]
  return `${String(h % 12 || 12).padStart(2, '0')}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`
}
const text = ref('')
watch([model, () => dates.timeFormat], () => text.value = show(model.value), { immediate: true })
function commit() {
  if (!text.value?.trim())
    model.value = ''
  else
    model.value = parseTime(text.value) ?? model.value
  text.value = show(model.value)
}
</script>

<template>
  <app-text-field
    v-model="text" v-bind="$attrs" :prepend-inner-icon="mdiClockOutline" autocomplete="off"
    :placeholder="dates.timeFormat === 'HH:mm' ? '--:--' : '--:-- --'" @blur="commit" @keydown.enter="commit"
  />
</template>
