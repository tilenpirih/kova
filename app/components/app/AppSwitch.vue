<script setup lang="ts">
import type { Density } from '~/utils/ui'

// Vuetify's VSwitch as this app set it (inset, color="primary"): a track and a thumb that grows when on, over a native
// checkbox with role="switch"; a spinner in the thumb while `loading`.
defineOptions({ inheritAttrs: false })
withDefaults(defineProps<{
  label?: string
  density?: Density
  disabled?: boolean
  loading?: boolean
  hint?: string
  persistentHint?: boolean
  hideDetails?: boolean | 'auto'
}>(), { density: 'default', hideDetails: false })
const model = defineModel<boolean | null>({ default: false })
const id = `input-${useId()}`
</script>

<template>
  <div class="selection-input switch" :class="[`selection-input--density-${density}`, $attrs.class]" :style="$attrs.style as never">
    <div class="selection-control" :class="{ 'selection-control--dirty': model, 'selection-control--disabled': disabled }">
      <div class="switch__wrapper">
        <div class="switch__track" @click="!disabled && (model = !model)" />
        <div class="selection-control__input switch__input">
          <input :id v-model="model" type="checkbox" role="switch" :disabled :aria-label="$attrs['aria-label'] as string" :aria-describedby="hint ? `${id}-hint` : undefined">
          <div class="switch__thumb" :class="{ 'switch__thumb--filled': loading }">
            <app-progress-circular v-if="loading" indeterminate :size="16" :width="2" class="switch__loader" />
          </div>
        </div>
      </div>
      <label v-if="label" :for="id" class="selection-control__label">{{ label }}</label>
    </div>
    <div v-if="hint && persistentHint && hideDetails !== true" :id="`${id}-hint`" class="selection-input__details">
      {{ hint }}
    </div>
  </div>
</template>

<style>
@layer components {
  .switch .selection-control__label {
    padding-inline-start: 10px;
  }
  .switch__wrapper {
    position: relative;
    display: inline-flex;
    flex: none;
    align-items: center;
    justify-content: center;
    height: var(--selection-size);
  }
  .switch__track {
    display: inline-flex;
    align-items: center;
    min-width: 52px;
    height: 32px;
    padding: 0 5px;
    border-radius: 9999px;
    background-color: rgb(var(--v-theme-surface-variant));
    opacity: 0.6;
    cursor: pointer;
    transition: background-color 0.2s cubic-bezier(0.4, 0, 0.2, 1);
  }
  .selection-control--dirty:not(.selection-control--disabled) .switch__track {
    background-color: rgb(var(--v-theme-primary));
  }
  .switch__input {
    position: absolute;
    width: 40px;
    height: 40px;
    transform: translateX(-10px);
    transition: transform 0.2s cubic-bezier(0.4, 0, 0.2, 1);
  }
  .selection-control--dirty .switch__input {
    transform: translateX(10px);
  }
  .switch__thumb {
    position: relative;
    display: flex;
    align-items: center;
    justify-content: center;
    width: 24px;
    height: 24px;
    overflow: hidden;
    border-radius: 50%;
    background-color: rgb(var(--v-theme-surface-bright));
    color: rgb(var(--v-theme-on-surface-bright));
    pointer-events: none;
    transform: scale(0.6666666667);
    transition:
      transform 0.15s 0.05s cubic-bezier(0, 0, 0.2, 1),
      background-color 0.2s cubic-bezier(0.4, 0, 0.2, 1);
  }
  .selection-control--dirty .switch__thumb,
  .switch__thumb--filled {
    transform: none;
  }
  .switch__loader {
    color: rgb(var(--v-theme-surface));
  }
  @media (forced-colors: active) {
    .switch__track,
    .switch__thumb {
      border: 1px solid;
      color: buttontext;
    }
    .switch__thumb {
      background-color: buttontext;
    }
    .selection-control--dirty .switch__track {
      background-color: highlight;
    }
  }
}
</style>
