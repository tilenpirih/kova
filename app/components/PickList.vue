<script setup lang="ts" generic="T">
import { VAutocomplete } from 'vuetify/components/VAutocomplete'
import { VSelect } from 'vuetify/components/VSelect'

// A select, and with a lot to pick from one to type in: only then, as on a phone such a field brings up the keyboard,
// which a handful of labels don't need. Its props are either's.
defineOptions({ inheritAttrs: false })
const props = defineProps<{ items: T[], multiple?: boolean }>()
const slots = defineSlots<{ selection?: (_: { item: T }) => unknown }>()
const long = computed(() => props.items.length > 15)
</script>

<template>
  <component :is="long ? VAutocomplete : VSelect" v-bind="{ ...$attrs, ...(long && multiple && { clearOnSelect: true }) }" :items="items" :multiple="multiple">
    <template v-if="slots.selection" #selection="{ item }">
      <slot name="selection" :item="item as T" />
    </template>
  </component>
</template>
