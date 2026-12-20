<script setup lang="ts">
import { mdiChevronDown, mdiChevronUp } from '@mdi/js'

// Vuetify's VNumberInput with its stacked control: a number field with up and down buttons at its end.
const props = withDefaults(defineProps<{ min?: number, max?: number, step?: number }>(), { min: -Infinity, max: Infinity, step: 1 })
const model = defineModel<number | null>()

const text = computed({
  get: () => model.value ?? null,
  set: (value: string | number | null) => model.value = value === '' || value === null ? null : Number(value),
})
const clamp = (value: number) => Math.min(props.max, Math.max(props.min, value))
function bump(by: number) {
  model.value = clamp((model.value ?? 0) + by)
}
</script>

<template>
  <app-text-field v-model="text" type="number" inputmode="decimal" :min="Number.isFinite(min) ? min : undefined" :max="Number.isFinite(max) ? max : undefined" :step class="number-input">
    <template #append-inner>
      <hr class="divider divider--vertical">
      <div class="number-input__control">
        <app-btn class="number-input__btn" :icon="mdiChevronDown" size="small" variant="text" tabindex="-1" aria-hidden="true" :disabled="model != null && model - step < min" @click="bump(-step)" />
        <hr class="divider">
        <app-btn class="number-input__btn" :icon="mdiChevronUp" size="small" variant="text" tabindex="-1" aria-hidden="true" :disabled="model != null && model + step > max" @click="bump(step)" />
      </div>
    </template>
  </app-text-field>
</template>

<style>
@layer components {
  .number-input input[type='number'] {
    appearance: textfield;
  }
  .number-input input[type='number']::-webkit-outer-spin-button,
  .number-input input[type='number']::-webkit-inner-spin-button {
    appearance: none;
  }
  .number-input .field:has(.number-input__control) {
    padding-inline-end: 0;
  }
  .number-input .field__append-inner {
    align-self: stretch;
    overflow: hidden;
    border-start-end-radius: inherit;
    border-end-end-radius: inherit;
  }
  .number-input .field__append-inner > .divider--vertical {
    margin-inline: 0 -1px;
  }
  .number-input__control {
    display: flex;
    flex-direction: column-reverse;
    height: 100%;
  }
  .number-input__btn.btn {
    flex: 1;
    height: auto;
    border-radius: 0;
    background-color: transparent;
  }
}
</style>
