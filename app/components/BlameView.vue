<script setup lang="ts">
import type { Blame } from '#shared/types/git'

// Each run of lines with the commit that last changed it. The commit column stays put while the code scrolls sideways.
// ponytail: plain text, no highlighting; diffs' File with line annotations could draw it highlighted.
const props = defineProps<{ owner: string, name: string, spec: string }>()
const { data, error, status } = useFetch<Blame>(`/api/repos/${props.owner}/${props.name}/blame`, { query: { spec: toRef(() => props.spec) } })
// Each hunk's first line number.
const starts = computed(() => {
  let line = 1
  return data.value?.hunks.map(h => (line += h.lines.length) - h.lines.length) ?? []
})
</script>

<template>
  <div class="overflow-auto relative">
    <v-progress-linear v-if="status === 'pending'" indeterminate absolute />
    <v-alert v-if="error" type="warning" variant="tonal" class="m-4" :text="error.statusMessage || 'Not found'" />
    <div v-else-if="data" class="font-code text-body-small min-w-max" @click="followLink">
      <div v-for="(h, i) in data.hunks" :key="i" class="flex hairline-b">
        <div class="sticky left-0 z-1 w-44 sm:w-72 shrink-0 flex gap-2 px-3 py-1 bg-surface hairline-r font-body min-w-0">
          <user-avatar :name="data.commits[h.sha]!.author" :size="18" class="mt-0.5" />
          <div class="min-w-0 flex-1">
            <a :href="repoPath(owner, name, 'commit', h.sha)" class="block truncate text-on-surface no-underline hover:underline" :title="data.commits[h.sha]!.subject">
              {{ data.commits[h.sha]!.subject }}
            </a>
            <span class="text-medium-emphasis" :title="fullDate(data.commits[h.sha]!.date)">{{ data.commits[h.sha]!.author }} · {{ timeAgo(data.commits[h.sha]!.date) }}</span>
          </div>
        </div>
        <div class="py-1">
          <div v-for="(line, j) in h.lines" :key="j" class="flex leading-5">
            <span class="w-12 shrink-0 pr-3 text-right text-medium-emphasis select-none">{{ starts[i]! + j }}</span>
            <span class="whitespace-pre pr-4">{{ line }}</span>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>
