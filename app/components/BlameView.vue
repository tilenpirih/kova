<script setup lang="ts">
import type { Blame } from '#shared/types/git'

// Each run of lines with the commit that last changed it. The commit column stays put while the code scrolls sideways.
const props = defineProps<{ owner: string, name: string, spec: string }>()
const { data, error, status } = useFetch<Blame>(`/api/repos/${props.owner}/${props.name}/blame`, { query: { spec: toRef(() => props.spec) } })
// Each hunk's first line number.
const starts = computed(() => {
  let line = 1
  return data.value?.hunks.map(h => (line += h.lines.length) - h.lines.length) ?? []
})
// Highlighted in the browser once it's here (the server sends plain lines); plain until then, or if it can't be.
const html = ref<string[]>()
watch(data, async blame => {
  html.value = undefined
  if (blame)
    html.value = await highlightLines(blame.hunks.flatMap(h => h.lines), props.spec.split('/').at(-1)!)
}, { immediate: true })
</script>

<template>
  <div class="overflow-auto relative">
    <v-progress-linear v-if="status === 'pending'" indeterminate absolute />
    <v-alert v-if="error" type="warning" variant="tonal" class="m-4" :text="errorMessage(error)" />
    <div v-if="data?.ignoring" class="sticky left-0 w-fit px-3 py-2 text-body-small text-medium-emphasis">
      {{ t('Without the commits listed in {file}', { file: '.git-blame-ignore-revs' }) }}
    </div>
    <div v-if="data" class="font-code text-body-small min-w-max" @click="followLink">
      <div v-for="(h, i) in data.hunks" :key="i" class="flex hairline-b">
        <div class="sticky left-0 z-1 w-44 sm:w-72 shrink-0 flex gap-2 px-3 py-1 bg-surface hairline-r font-body min-w-0">
          <user-avatar :name="data.commits[h.sha]!.author" :size="18" class="mt-0.5" />
          <div class="min-w-0 flex-1">
            <a :href="repoPath(owner, name, 'commit', h.sha)" class="block truncate text-on-surface no-underline hover:underline" :title="data.commits[h.sha]!.subject">
              {{ data.commits[h.sha]!.subject }}
            </a>
            <span class="text-medium-emphasis" :title="fullDate(data.commits[h.sha]!.date)">{{ data.commits[h.sha]!.author }} · {{ timeAgo(data.commits[h.sha]!.date) }}</span>
          </div>
          <a
            v-if="data.before[h.sha]" :href="repoPath(owner, name, 'blame', data.before[h.sha]!.sha, data.before[h.sha]!.path)" class="shrink-0 size-6 grid place-items-center rounded-full text-medium-emphasis hover:bg-surface-container-highest"
            :title="t('Blame before this change')" :aria-label="t('Blame before this change')"
          ><span class="i-mdiHistory size-4" /></a>
        </div>
        <div class="py-1">
          <div v-for="(line, j) in h.lines" :key="j" class="flex leading-5">
            <span class="w-12 shrink-0 pr-3 text-right text-medium-emphasis select-none">{{ starts[i]! + j }}</span>
            <!-- eslint-disable-next-line vue/no-v-html -- Shiki's output: the code escaped, its own spans around it -->
            <span v-if="html" class="shiki-line whitespace-pre pr-4" v-html="html[starts[i]! + j - 1]" />
            <span v-else class="whitespace-pre pr-4">{{ line }}</span>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>
