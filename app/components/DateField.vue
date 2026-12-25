<script setup lang="ts">
import { mdiCalendar } from '@mdi/js'

// From TIM: v-model as 'YYYY-MM-DD' (a calendar day, no time zone); v-date-input itself works in Dates. Shown and
// typed in the user's date format (Settings → Profile); weeks start on Monday but where the month is written first.
const model = defineModel<string | null>()
const adapter = useDate()
const dates = useDates()
const value = computed({
  get: () => model.value ? adapter.parseISO(model.value) : null,
  set: (v: unknown) => model.value = v ? adapter.toISO(v) : null,
})
</script>

<template>
  <v-date-input
    v-model="value" prepend-icon="" :prepend-inner-icon="mdiCalendar" :display-format="dates.formatDay"
    :input-format="dates.dateFormat.toLowerCase()" :first-day-of-week="dates.dateFormat.startsWith('MM') ? 0 : 1"
  />
</template>
