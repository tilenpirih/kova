<script setup lang="ts">
import type { Density } from '~/utils/ui'
import { RADIO_GROUP } from '~/utils/ui'

// Vuetify's VRadioGroup: its radios in a column, one name, the model the picked radio's value.
const props = withDefaults(defineProps<{ density?: Density }>(), { density: 'default' })
const model = defineModel<any>()
provide(RADIO_GROUP, {
  name: `radio-${useId()}`,
  density: () => props.density,
  selected: value => model.value === value,
  select: value => model.value = value,
})
</script>

<template>
  <div class="radio-group" role="radiogroup">
    <slot />
  </div>
</template>

<style>
@layer components {
  .radio-group {
    display: flex;
    flex: 1 1 auto;
    flex-direction: column;
  }
}
</style>
