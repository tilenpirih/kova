<script setup lang="ts">
import type { Repo } from '#shared/types/git'
import { mdiSourceBranch, mdiSourcePull } from '@mdi/js'

// "You just pushed feature": one click to its pull request. For those who pushed in the last hours, and only until
// there is one.
const props = defineProps<{ repo: Repo }>()
const user = useUser()
const { data: pushed } = await useFetch<{ owner: string, name: string, base: string, head: string }[]>(`/api/repos/${props.repo.owner}/${props.repo.name}/pulls/pushed`, { immediate: !!user.value, default: () => [] })
</script>

<template>
  <div v-if="pushed.length" class="flex flex-col gap-2">
    <div v-for="p in pushed" :key="p.head" class="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-lg px-4 py-2 bg-surface-container text-body-medium">
      <v-icon :icon="mdiSourceBranch" size="20" color="primary" />
      <i18n-t tag="span" class="flex-1 min-w-40" keypath="You just pushed {branch}.">
        <template #branch>
          <b class="font-code break-all">{{ p.head }}</b>
        </template>
      </i18n-t>
      <v-btn :to="comparePath(p.owner, p.name, p.base, p.head)" :prepend-icon="mdiSourcePull" color="primary" variant="tonal" size="small" :text="t('Open a pull request')" />
    </div>
  </div>
</template>
