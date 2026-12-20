<script setup lang="ts">
import type { Density } from '~/utils/ui'
import { ButtonGroup } from '@vuetify/v0'

// Vuetify's VBtnToggle: an <app-btn-group> whose buttons with a `value` pick the model, through vuetify0's ButtonGroup;
// only the picked one takes the colour. An aria-label names the group.
defineOptions({ inheritAttrs: false })
defineProps<{
  variant?: 'elevated' | 'flat' | 'tonal' | 'outlined' | 'text' | 'plain'
  color?: string
  density?: Density
  divided?: boolean
  mandatory?: boolean
}>()
const model = defineModel<any>()
</script>

<template>
  <button-group v-slot="{ attrs }" v-model="model" :mandatory renderless>
    <app-btn-group v-bind="{ ...attrs, ...$attrs }" :variant :color :density :divided toggle>
      <slot />
    </app-btn-group>
  </button-group>
</template>
