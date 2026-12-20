<script setup lang="ts">
import { mdiRadioboxBlank, mdiRadioboxMarked } from '@mdi/js'
import { RADIO_GROUP } from '~/utils/ui'

// Vuetify's VRadio, inside <app-radio-group>; the #label slot for a label with more in it.
const props = defineProps<{ value: unknown, label?: string, disabled?: boolean }>()
const group = inject(RADIO_GROUP)!
const id = `input-${useId()}`
const checked = computed(() => group.selected(props.value))
</script>

<template>
  <div class="selection-control radio" :class="[`selection-input--density-${group.density()}`, { 'selection-control--dirty': checked, 'selection-control--disabled': disabled }]">
    <div class="selection-control__input">
      <app-icon :icon="checked ? mdiRadioboxMarked : mdiRadioboxBlank" />
      <input :id type="radio" :name="group.name" :checked :disabled @change="group.select(value)">
    </div>
    <label v-if="label || $slots.label" :for="id" class="selection-control__label"><slot name="label">{{ label }}</slot></label>
  </div>
</template>
