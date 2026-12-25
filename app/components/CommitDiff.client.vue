<script setup lang="ts">
import type { CodeViewItem, DiffLineAnnotation, FileDiffMetadata, SelectedLineRange } from '@pierre/diffs'
import type { GitStatus } from '@pierre/trees'
import type { IssueComment } from '#shared/types/issues'
import { parsePatchFiles } from '@pierre/diffs'
import { render } from 'vue'
import DiffThread from './DiffThread.vue'

// A commit's or pull request's changes: a tree of the files beside all their diffs. The patch (`src`) loads and parses
// in the browser, where CodeView runs, so a big one is neither held by the server's render nor sent twice in the page.
// Comments on lines show under their line, and the gutter's "+" starts one (`canComment`); on a pull request threads
// can be resolved and suggestions applied; each file has a "Viewed" box (`viewed`: path → the version seen), and a
// viewed file folds until it changes. A file a program wrote (a lock file) is folded until its button opens it.
const props = defineProps<{
  src: string
  diffStyle: 'split' | 'unified'
  /** Where its pictures are, before and after: a function from the side and a path to their URL. */
  picture?: (side: 'before' | 'after', path: string) => string | undefined
  threads?: IssueComment[]
  canComment?: boolean
  /** Only lines of the new version take comments: the old one here isn't the base's (what changed since a review). */
  newOnly?: boolean
  canResolve?: boolean
  canApply?: boolean
  /** Suggestions picked to be applied together, when there are several. */
  picked?: number[]
  headSha?: string | null
  viewed?: Record<string, string>
  /** Line comments may wait in a review (pull requests); `reviewing`: the viewer has some waiting. */
  review?: boolean
  reviewing?: boolean
  /** Saves a line comment, and says whether it did; a prop, not an event, so the thread can wait for it. */
  onComment?: (at: { path: string, line: number, startLine?: number, side: 'additions' | 'deletions', body: string, pending: boolean }) => Promise<boolean>
}>()

const emit = defineEmits<{
  remove: [comment: number]
  resolve: [at: { path: string, line: number, side: 'additions' | 'deletions', commitSha: string | null, resolved: boolean }]
  apply: [comment: number]
  pick: [comment: number]
  viewed: [path: string, blob: string | null]
}>()

const { hideSpace, narrow } = useDiffStyle()
const { data, status, error } = useFetch<{ patch: string | null, generated: string[] }>(() => hideSpace.value ? `${props.src}${props.src.includes('?') ? '&' : '?'}w=1` : props.src, { server: false })

const STATUS: Record<FileDiffMetadata['type'], GitStatus> = { 'change': 'modified', 'rename-pure': 'renamed', 'rename-changed': 'renamed', 'new': 'added', 'deleted': 'deleted' }

// Where a thread is: file, side, line.
interface Spot { path: string, side: 'additions' | 'deletions', line: number }
const keyOf = (s: Spot) => `${s.path}\n${s.side}\n${s.line}`
// The new comment's spot; `start` when it's on several lines (dragged along the gutter's "+").
const composer = ref<Spot & { start?: number }>()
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

/** Marked viewed at this version of the file. */
const isViewed = (f: FileDiffMetadata) => !!props.viewed && !!f.newObjectId && props.viewed[f.name] === f.newObjectId
const files = computed(() => data.value?.patch ? parsePatchFiles(data.value.patch).flatMap(p => p.files) : [])
const generated = computed(() => new Set(data.value?.generated))
const opened = ref(new Set<string>())
// CodeView draws a file again when its version changes: one more each time its threads, the new comment's place or its
// fold do.
const versions = new Map<string, { look: string, version: number }>()
function versionOf(file: string, look: string) {
  const last = versions.get(file)
  if (last?.look === look)
    return last.version
  const version = (last?.version ?? 0) + 1
  versions.set(file, { look, version })
  return version
}
const items = computed(() => files.value.map((f): CodeViewItem<string> => {
  const spots = new Map<string, Spot>()
  for (const [key, list] of threadsAt.value) {
    if (list[0]!.path === f.name)
      spots.set(key, { path: f.name, side: list[0]!.side!, line: list[0]!.line! })
  }
  if (composer.value?.path === f.name)
    spots.set(keyOf(composer.value), composer.value)
  const annotations: DiffLineAnnotation<string>[] = [...spots.values()].map(s => ({ side: s.side, lineNumber: s.line, metadata: keyOf(s) }))
  const collapsed = isViewed(f) || (generated.value.has(f.name) && !opened.value.has(f.name) && !spots.size)
  return { id: f.name, type: 'diff', fileDiff: f, annotations, collapsed, version: versionOf(f.name, `${collapsed} ${[...spots.keys()].join(' ')}`) }
}))
const viewedCount = computed(() => files.value.filter(isViewed).length)

/** A line's text in the new version, from the diff's hunks; null where the diff doesn't show it. */
function lineText(path: string, line: number) {
  const f = files.value.find(x => x.name === path)
  const hunk = f?.hunks.find(h => line >= h.additionStart && line < h.additionStart + h.additionCount)
  const text = hunk && f!.additionLines[hunk.additionLineIndex + line - hunk.additionStart]
  return typeof text === 'string' ? text.replace(/\r?\n$/, '') : null
}
/** Lines `from` to `to` (one line when they're the same), or null if the diff doesn't show them all. */
function linesText(path: string, from: number, to: number) {
  const lines = Array.from({ length: to - from + 1 }, (_, i) => lineText(path, from + i))
  return lines.includes(null) ? null : lines.join('\n')
}

// The "Viewed" box in each file's header: plain DOM that CodeView slots in, made once per file.
const boxes = new Map<string, HTMLInputElement>()
function viewedBox(f: FileDiffMetadata) {
  if (!props.viewed)
    return undefined
  let input = boxes.get(f.name)
  if (!input) {
    input = document.createElement('input')
    input.type = 'checkbox'
    input.addEventListener('change', () => emit('viewed', f.name, input!.checked ? (f.newObjectId ?? null) : null))
    boxes.set(f.name, input)
  }
  input.checked = isViewed(f)
  const label = document.createElement('label')
  label.className = 'viewed-box'
  label.append(input, t('Viewed'))
  return label
}
watch(() => props.viewed, () => files.value.forEach(f => boxes.get(f.name) && (boxes.get(f.name)!.checked = isViewed(f))))
// A generated file's button there, which opens and folds it.
const foldButtons = new Map<string, HTMLButtonElement>()
function foldButton(f: FileDiffMetadata) {
  if (!generated.value.has(f.name))
    return undefined
  let button = foldButtons.get(f.name)
  if (!button) {
    button = document.createElement('button')
    button.type = 'button'
    button.className = 'viewed-box'
    button.title = t('A program wrote this file')
    button.addEventListener('click', () => opened.value.delete(f.name) || opened.value.add(f.name))
    foldButtons.set(f.name, button)
  }
  const open = opened.value.has(f.name)
  // A phone's header has room for the name or for all of this.
  if (narrow.value)
    button.textContent = open ? t('Hide') : t('Show')
  else
    button.textContent = open ? t('Generated · fold') : t('Generated · show')
  return button
}
// A changed picture's button there: git's diff says no more of it than that it differs.
const comparing = shallowRef<{ name: string, before?: string, after?: string }>()
const pictureButtons = new Map<string, HTMLButtonElement>()
function pictureButton(f: FileDiffMetadata) {
  if (!props.picture || !isPicture(f.name))
    return undefined
  let button = pictureButtons.get(f.name)
  if (!button) {
    button = document.createElement('button')
    button.type = 'button'
    button.className = 'viewed-box'
    button.textContent = f.type === 'new' || f.type === 'deleted' ? t('See the picture') : t('Compare the pictures')
    button.addEventListener('click', () => comparing.value = {
      name: f.name,
      before: f.type === 'new' ? undefined : props.picture!('before', f.prevName ?? f.name),
      after: f.type === 'deleted' ? undefined : props.picture!('after', f.name),
    })
    pictureButtons.set(f.name, button)
  }
  return button
}
function headerMetadata(f: FileDiffMetadata) {
  const parts = [foldButton(f), pictureButton(f), viewedBox(f)].filter(e => !!e)
  if (parts.length < 2)
    return parts[0]
  const both = document.createElement('span')
  both.append(...parts)
  return both
}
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
      canResolve: () => !!props.canResolve,
      canApply: () => !!props.canApply,
      picked: () => props.picked,
      // From a comment's first line; without one, the new comment's (its range only when it's this thread's).
      lineText: (from?: number) => spot.side === 'additions'
        ? linesText(spot.path, from ?? (composer.value && keyOf(composer.value) === key ? composer.value.start : undefined) ?? spot.line, spot.line)
        : null,
      lines: () => composer.value?.start && keyOf(composer.value) === key ? `${composer.value.start}–${spot.line}` : undefined,
      submit: async (body: string, pending: boolean) => {
        if (await props.onComment?.({ ...spot, startLine: composer.value?.start, body, pending }))
          composer.value = undefined
      },
      review: !!props.review,
      reviewing: () => !!props.reviewing,
      onRemove: (comment: number) => emit('remove', comment),
      onResolve: (resolved: boolean) => emit('resolve', { ...spot, commitSha: threadsAt.value.get(key)?.[0]?.commitSha ?? null, resolved }),
      onApply: (comment: number) => emit('apply', comment),
      onPick: (comment: number) => emit('pick', comment),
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
  const [start, end] = [Math.min(range.start, range.end), Math.max(range.start, range.end)]
  const side = range.side ?? 'additions'
  if (props.newOnly && side === 'deletions')
    return toast.info(t('Comment on a deleted line under “All changes”'))
  composer.value = { path, side, line: end, start: start < end && (range.endSide ?? side) === side ? start : undefined }
}
onBeforeUnmount(() => mounted.forEach(el => render(null, el)))
</script>

<template>
  <v-progress-linear v-if="status === 'pending'" indeterminate />
  <v-empty-state v-else-if="error" :headline="t('Couldn\'t load the changes')" :text="errorMessage(error)" />
  <v-empty-state v-else-if="data?.patch === ''" :headline="hideSpace ? t('Only spaces changed') : t('No files changed')" />
  <v-empty-state v-else-if="!data?.patch" :headline="t('Too big to show here')" :text="t('Browse its files instead, or clone the repository.')" />
  <div v-else class="flex">
    <aside class="hidden md:flex w-72 shrink-0 flex-col hairline-r">
      <div class="px-4 py-2 text-label-large text-medium-emphasis">
        {{ t('{count} file changed | {count} files changed', files.length) }}
        <template v-if="viewed">
          {{ t('· {viewedCount} viewed', { viewedCount }) }}
        </template>
      </div>
      <v-progress-linear v-if="viewed" :model-value="files.length ? viewedCount / files.length * 100 : 0" color="success" height="2" :aria-label="t('Files viewed')" />
      <repo-tree class="flex-1 min-h-0" :paths="paths" :git-status="gitStatus" expanded @select="id => id.endsWith('/') || (target = { id })" />
    </aside>
    <code-view
      class="flex-1 min-w-0" :items="items" :diff-style="diffStyle" :scroll-to="target"
      :render-annotation="threads || canComment ? renderAnnotation : undefined" :on-gutter-click="canComment ? startComment : undefined"
      :render-header-metadata="headerMetadata"
    />
    <picture-diff v-if="comparing" v-bind="comparing" @close="comparing = undefined" />
  </div>
</template>

<style>
/* In CodeView's file headers (slotted, so the page's styles apply). */
.viewed-box {
  display: inline-flex;
  align-items: center;
  gap: 0.375rem;
  padding: 0.125rem 0.5rem;
  border: 0;
  border-radius: 6px;
  background: none;
  color: inherit;
  font: 500 0.75rem/1.5 var(--v-font-body);
  cursor: pointer;
  user-select: none;
}
.viewed-box:hover {
  background: rgba(var(--v-theme-on-surface), 0.06);
}
.viewed-box input {
  accent-color: rgb(var(--v-theme-success));
  margin: 0;
}
</style>
