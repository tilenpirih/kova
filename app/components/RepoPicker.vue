<script setup lang="ts">
// Repositories to pick from (one, or several when the model is a list), as owner/name. Asked of the server as you type:
// it gives 200 at a time, and an organization may have thousands. `org`: only its own and its subgroups', `relative` by
// their path in it (platform/api).
const props = defineProps<{ org?: string, relative?: boolean, writable?: boolean, except?: string }>()
const picked = defineModel<string | string[]>()
const search = ref('')
// What's picked is written in the field: that's no search, or opening it again would find that one alone.
const typed = refDebounced(computed(() => search.value === picked.value ? '' : search.value ?? ''), 250)
const { data: found, status } = useFetch('/api/repos', {
  query: computed(() => ({ q: typed.value || undefined, writable: props.writable ? '' : undefined, owner: props.org, subgroups: props.org && 1 })),
  server: false,
  default: () => [],
})
// What's picked comes first, until something is looked for.
const items = computed(() => [...new Set([
  ...(typed.value ? [] : [picked.value ?? []].flat()),
  ...found.value.map(r => `${r.owner}/${r.name}`).filter(r => r !== props.except).map(r => props.relative ? r.slice(props.org!.length + 1) : r),
])])
</script>

<template>
  <v-autocomplete
    v-model="picked" v-model:search="search" :items="items" :label="t('Repositories')" :multiple="Array.isArray(picked)" :chips="Array.isArray(picked)"
    closable-chips clear-on-select no-filter :loading="status === 'pending'"
  >
    <template v-if="Array.isArray(picked)" #chip="{ props: chip, item }">
      <v-chip v-bind="chip" :close-label="t('Remove {name}', { name: String(item) })" />
    </template>
  </v-autocomplete>
</template>
