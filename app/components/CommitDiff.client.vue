<script setup lang="ts">
import type { CodeViewItem, FileDiffMetadata } from '@pierre/diffs'
import type { GitStatus } from '@pierre/trees'
import { parsePatchFiles } from '@pierre/diffs'

// A commit's changes: a tree of the files beside all their diffs. The patch (`src`) loads and parses in the browser,
// where CodeView runs, so a big one is neither held by the server's render nor sent twice in the page.
const props = defineProps<{ src: string, diffStyle: 'split' | 'unified' }>()

const { data, status } = useFetch<{ patch: string | null }>(() => props.src, { server: false })

const STATUS: Record<FileDiffMetadata['type'], GitStatus> = { 'change': 'modified', 'rename-pure': 'renamed', 'rename-changed': 'renamed', 'new': 'added', 'deleted': 'deleted' }

const files = computed(() => data.value?.patch ? parsePatchFiles(data.value.patch).flatMap(p => p.files) : [])
const items = computed(() => files.value.map((f): CodeViewItem<undefined> => ({ id: f.name, type: 'diff', fileDiff: f, version: 0 })))
const paths = computed(() => files.value.map(f => f.name))
const gitStatus = computed(() => files.value.map(f => ({ path: f.name, status: STATUS[f.type] })))
const target = ref<{ id: string }>()
</script>

<template>
  <v-progress-linear v-if="status === 'pending'" indeterminate />
  <v-empty-state v-else-if="!data?.patch" headline="This commit is too big to show" text="Browse its files instead, or clone the repository." />
  <div v-else class="flex">
    <aside class="hidden md:flex w-72 shrink-0 flex-col hairline-r">
      <div class="px-4 py-2 text-label-large text-medium-emphasis">
        {{ files.length }} {{ files.length === 1 ? 'file' : 'files' }} changed
      </div>
      <repo-tree class="flex-1 min-h-0" :paths="paths" :git-status="gitStatus" expanded @select="id => target = { id }" />
    </aside>
    <code-view class="flex-1 min-w-0" :items="items" :diff-style="diffStyle" :scroll-to="target" />
  </div>
</template>
