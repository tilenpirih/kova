<script setup lang="ts">
import type { Repo } from '#shared/types/git'
import { mdiSourceBranch, mdiTagOutline } from '@mdi/js'

// Branches and tags to switch to. `current` may be a commit SHA, which isn't in the list but shows as typed.
const props = defineProps<{ repo: Repo, current?: string }>()

const emit = defineEmits<{ change: [ref: string] }>()

// The list only once it's focused: a repo with a thousand tags made each page's render go through all of them for a
// closed menu. The current one shows as typed until then, as a SHA does.
const focused = ref(false)
const items = computed(() => focused.value
  ? [
      ...props.repo.branches.map(name => ({ title: name, value: name, icon: mdiSourceBranch })),
      ...props.repo.tags.map(name => ({ title: name, value: name, icon: mdiTagOutline })),
    ]
  : [])
</script>

<template>
  <app-select
    autocomplete
    :model-value="current" :items="items" :prepend-inner-icon="mdiSourceBranch" density="compact" hide-details
    :aria-label="t('Branch or tag')" @focus="focused = true" @update:model-value="(ref: string | null) => ref && ref !== current && emit('change', ref)"
  >
    <template #item="{ props: itemProps, item }">
      <app-list-item v-bind="itemProps" :prepend-icon="item.icon" density="compact" />
    </template>
  </app-select>
</template>
