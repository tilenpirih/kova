<script setup lang="ts">
import type { Density } from '~/utils/ui'
import { mdiCheckboxBlankOutline, mdiCheckboxMarked } from '@mdi/js'

// Vuetify's VCheckbox (color="primary" in this app): a native checkbox under the icon, the label beside it.
defineOptions({ inheritAttrs: false })
withDefaults(defineProps<{ label?: string, density?: Density, trueIcon?: string, disabled?: boolean }>(), { density: 'default' })
const model = defineModel<boolean | null>({ default: false })
const id = `input-${useId()}`
</script>

<template>
  <div class="selection-input checkbox" :class="[`selection-input--density-${density}`, $attrs.class]" :style="$attrs.style as never" :title="$attrs.title as string">
    <div class="selection-control" :class="{ 'selection-control--dirty': model, 'selection-control--disabled': disabled }">
      <div class="selection-control__input">
        <app-icon :icon="model ? (trueIcon ?? mdiCheckboxMarked) : mdiCheckboxBlankOutline" />
        <input :id v-model="model" type="checkbox" :disabled :aria-label="$attrs['aria-label'] as string">
      </div>
      <label v-if="label || $slots.label" :for="id" class="selection-control__label"><slot name="label">{{ label }}</slot></label>
    </div>
  </div>
</template>
