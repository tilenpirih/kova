<script setup lang="ts">
import { CHIP_GROUP } from '~/utils/ui'

// Vuetify's VChipGroup: chips with a `value` to pick, one (the model is the value) or several (`multiple`: an array).
// The picked ones take selected-class; `column` wraps them instead of scrolling sideways.
const props = defineProps<{ multiple?: boolean, mandatory?: boolean, column?: boolean, selectedClass?: string }>()
const model = defineModel<any>()

const picked = (value: unknown) => props.multiple ? ((model.value ?? []) as unknown[]).includes(value) : model.value === value
provide(CHIP_GROUP, {
  selected: picked,
  selectedClass: () => props.selectedClass,
  toggle(value) {
    if (props.multiple) {
      const list = (model.value ?? []) as unknown[]
      if (!list.includes(value))
        model.value = [...list, value]
      else if (!props.mandatory || list.length > 1)
        model.value = list.filter(v => v !== value)
    }
    else if (model.value !== value) {
      model.value = value
    }
    else if (!props.mandatory) {
      model.value = undefined
    }
  },
})
</script>

<template>
  <div class="chip-group" :class="{ 'chip-group--column': column }" role="group">
    <slot />
  </div>
</template>

<style>
@layer components {
  .chip-group {
    display: flex;
    max-width: 100%;
    min-width: 0;
    overflow-x: auto;
    padding: 4px 0;
    scrollbar-width: none;
  }
  /* A row that scrolls sideways, as Vuetify's slide group: the chips keep their width. */
  .chip-group > .chip {
    flex: none;
    margin: 4px 8px 4px 0;
  }
  .chip-group--column {
    flex-wrap: wrap;
    white-space: normal;
  }
}
</style>
