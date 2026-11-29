<script setup lang="ts">
import type { CodeViewItem, DiffLineAnnotation, FileDiffMetadata, SelectedLineRange } from '@pierre/diffs'
import type { GitStatus } from '@pierre/trees'
import type { IssueComment } from '#shared/types/issues'
import { parsePatchFiles } from '@pierre/diffs'
import { render } from 'vue'
import DiffThread from './DiffThread.vue'

// A commit's or pull request's changes: a tree of the files beside all their diffs. The patch (`src`) loads and parses
// in the browser, where CodeView runs, so a big one is neither held by the server's render nor sent twice in the page.
// On a pull request, comments on lines show under their line, and the gutter's "+" starts one (`canComment`).
const props = defineProps<{ src: string, diffStyle: 'split' | 'unified', threads?: IssueComment[], canComment?: boolean, headSha?: string | null }>()
const emit = defineEmits<{ comment: [at: { path: string, line: number, side: 'additions' | 'deletions', body: string }] }>()

const { data, status } = useFetch<{ patch: string | null }>(() => props.src, { server: false })

const STATUS: Record<FileDiffMetadata['type'], GitStatus> = { 'change': 'modified', 'rename-pure': 'renamed', 'rename-changed': 'renamed', 'new': 'added', 'deleted': 'deleted' }

// Where a thread is: file, side, line.
interface Spot { path: string, side: 'additions' | 'deletions', line: number }
const keyOf = (s: Spot) => `${s.path}\n${s.side}\n${s.line}`
const composer = ref<Spot>()
const threadsAt = computed(() => {
  const map = new Map<string, IssueComment[]>()
  for (const c of props.threads ?? []) {
    if (c.path && c.line && c.side) {
      const key = keyOf({ path: c.path, side: c.side, line: c.line })
      map.set(key, [...(map.get(key) ?? []), c])
    }
  }
  return map
})

const files = computed(() => data.value?.patch ? parsePatchFiles(data.value.patch).flatMap(p => p.files) : [])
const items = computed(() => files.value.map((f): CodeViewItem<string> => {
  const spots = new Map<string, Spot>()
  for (const [key, list] of threadsAt.value) {
    if (list[0]!.path === f.name)
      spots.set(key, { path: f.name, side: list[0]!.side!, line: list[0]!.line! })
  }
  if (composer.value?.path === f.name)
    spots.set(keyOf(composer.value), composer.value)
  const annotations: DiffLineAnnotation<string>[] = [...spots.values()].map(s => ({ side: s.side, lineNumber: s.line, metadata: keyOf(s) }))
  // A new version when its threads change, so CodeView draws them.
  return { id: f.name, type: 'diff', fileDiff: f, annotations, version: annotations.length + (composer.value?.path === f.name ? 1000 : 0) }
}))
const paths = computed(() => files.value.map(f => f.name))
const gitStatus = computed(() => files.value.map(f => ({ path: f.name, status: STATUS[f.type] })))
const target = ref<{ id: string }>()

// Each annotated line gets its thread, mounted once into an element CodeView slots in (the page's styles reach it).
const appContext = getCurrentInstance()!.appContext
const mounted = new Map<string, HTMLElement>()
function renderAnnotation(annotation: DiffLineAnnotation<string>) {
  const key = annotation.metadata
  let el = mounted.get(key)
  if (!el) {
    const [path = '', side, line] = key.split('\n')
    const spot: Spot = { path, side: side as Spot['side'], line: Number(line) }
    el = document.createElement('div')
    const vnode = h(DiffThread, {
      comments: () => threadsAt.value.get(key) ?? [],
      composing: () => !!composer.value && keyOf(composer.value) === key,
      canComment: !!props.canComment,
      headSha: () => props.headSha ?? null,
      onSubmit: (body: string) => emit('comment', { ...spot, body }),
      onReply: () => composer.value = spot,
      onCancel: () => composer.value = undefined,
    })
    vnode.appContext = appContext
    render(vnode, el)
    mounted.set(key, el)
  }
  return el
}
function startComment(range: SelectedLineRange, path: string) {
  composer.value = { path, side: range.side ?? 'additions', line: range.end }
}
// The page saved the comment and refreshed: the thread has it now.
watch(() => props.threads, () => composer.value = undefined)
onBeforeUnmount(() => mounted.forEach(el => render(null, el)))
</script>

<template>
  <v-progress-linear v-if="status === 'pending'" indeterminate />
  <v-empty-state v-else-if="!data?.patch" headline="Too big to show here" text="Browse its files instead, or clone the repository." />
  <div v-else class="flex">
    <aside class="hidden md:flex w-72 shrink-0 flex-col hairline-r">
      <div class="px-4 py-2 text-label-large text-medium-emphasis">
        {{ files.length }} {{ files.length === 1 ? 'file' : 'files' }} changed
      </div>
      <repo-tree class="flex-1 min-h-0" :paths="paths" :git-status="gitStatus" expanded @select="id => target = { id }" />
    </aside>
    <code-view
      class="flex-1 min-w-0" :items="items" :diff-style="diffStyle" :scroll-to="target"
      :render-annotation="threads || canComment ? renderAnnotation : undefined" :on-gutter-click="canComment ? startComment : undefined"
    />
  </div>
</template>
