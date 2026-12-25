<script setup lang="ts">
import { mdiCheck, mdiMagnify, mdiMenuDown } from '@mdi/js'

// One filter of a list as a button in its header, opening what can be picked, with a search once that's a lot. What's
// picked shows on the button (not with `plain`); picking it again takes it off. `none` adds "without one" as the value
// "-".
export interface FilterOption { value: string, title: string, color?: string }
const props = defineProps<{ label: string, options: FilterOption[], modelValue: string[], multiple?: boolean, people?: boolean, none?: string, plain?: boolean }>()
const emit = defineEmits<{ 'update:modelValue': [picked: string[]], 'open': [] }>()
defineSlots<{ activator?: (_: { props: Record<string, unknown> }) => unknown }>()

const open = ref(false)
const search = ref('')
watch(open, is => {
  if (is)
    emit('open')
  else
    search.value = ''
})
const all = computed(() => props.none ? [{ value: '-', title: props.none }, ...props.options] : props.options)
const shown = computed(() => {
  const q = (search.value ?? '').trim().toLowerCase()
  return q ? all.value.filter(o => o.title.toLowerCase().includes(q)) : all.value
})
// Hundreds of labels or people: the first ones, the rest by searching.
const MOST = 100
const current = computed(() => props.plain ? '' : props.modelValue.map(v => all.value.find(o => o.value === v)?.title ?? v).join(', '))

function pick(value: string) {
  const on = props.modelValue.includes(value)
  if (!props.multiple) {
    emit('update:modelValue', on ? [] : [value])
    open.value = false
  }
  // "None" and the rest rule each other out.
  else {
    emit('update:modelValue', on ? props.modelValue.filter(v => v !== value) : value === '-' ? ['-'] : [...props.modelValue.filter(v => v !== '-'), value])
  }
}
</script>

<template>
  <v-menu v-model="open" :close-on-content-click="false" location="bottom end">
    <template #activator="{ props: activator }">
      <slot name="activator" :props="activator" />
      <v-btn
        v-if="!$slots.activator" v-bind="activator" variant="text" size="small" class="shrink-0 px-2" :color="current ? 'primary' : undefined" :append-icon="mdiMenuDown"
        :class="{ 'text-medium-emphasis': !current && !plain }"
      >
        <span class="truncate max-w-56">{{ current ? `${label}: ${current}` : label }}</span>
      </v-btn>
    </template>
    <v-card min-width="240" max-width="340" class="bg-surface-container">
      <v-text-field
        v-if="all.length > 8" v-model="search" :prepend-inner-icon="mdiMagnify" :placeholder="t('Search')" :aria-label="t('Search')" autofocus
        density="compact" hide-details class="px-2 pt-2" @keydown.enter="shown[0] && pick(shown[0].value)"
      />
      <v-list density="compact" class="max-h-80 overflow-y-auto bg-transparent">
        <v-list-item v-for="o in shown.slice(0, MOST)" :key="o.value" :active="modelValue.includes(o.value)" color="primary" @click="pick(o.value)">
          <template v-if="(people || o.color) && o.value !== '-'" #prepend>
            <user-avatar v-if="people" :name="o.value" :size="22" :tooltip="false" class="mr-3" />
            <span v-else class="size-3.5 rounded-full mr-3" :style="{ background: o.color }" />
          </template>
          <v-list-item-title>{{ o.title }}</v-list-item-title>
          <template v-if="modelValue.includes(o.value)" #append>
            <v-icon :icon="mdiCheck" size="18" />
          </template>
        </v-list-item>
        <v-list-item v-if="!shown.length" :title="t('Nothing matches')" disabled />
        <v-list-item v-if="shown.length > MOST" :title="t('{count} more: search for them', { count: shown.length - MOST })" disabled />
      </v-list>
    </v-card>
  </v-menu>
</template>
