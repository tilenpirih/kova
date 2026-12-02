<script setup lang="ts">
import { mdiClockOutline } from '@mdi/js'
import { VTimeInput } from 'vuetify/labs/VTimeInput'

// v-model as 'HH:mm' (24 h), '' while empty; labs' v-time-input shown in the user's 12 or 24 hours. Its mask needs
// hh:mm, so a bare "9" is dropped on blur.
const model = defineModel<string>({ default: '' })
const dates = useDates()
</script>

<template>
  <v-time-input
    :model-value="model || null" prepend-icon="" :prepend-inner-icon="mdiClockOutline"
    :format="dates.timeFormat === 'HH:mm' ? '24hr' : 'ampm'" @update:model-value="model = $event ?? ''"
  />
</template>
