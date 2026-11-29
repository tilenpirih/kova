<script setup lang="ts" generic="A">
import type { CodeViewItem, CodeViewLineSelection, CodeViewOptions, DiffLineAnnotation, FileDiffMetadata, SelectedLineRange } from '@pierre/diffs'
import { CodeView } from '@pierre/diffs'

// @pierre/diffs' vanilla CodeView: files and diffs in one virtualized scroll area (this element), highlighted with
// Shiki in the light or dark theme Vuetify is in.
const props = defineProps<{
  items: CodeViewItem<A>[]
  diffStyle?: 'split' | 'unified'
  /** An item to scroll to; a new object scrolls again to the same one. */
  scrollTo?: { id: string }
  /** Lines selected and scrolled to when it opens. */
  selectedLines?: CodeViewLineSelection | null
  /** The element under an item's line annotation (line comments). */
  renderAnnotation?: (annotation: DiffLineAnnotation<A>, itemId: string) => HTMLElement | undefined
  /** A "+" in the gutter of a diff's lines, and what it does. */
  onGutterClick?: (range: SelectedLineRange, itemId: string) => void
  /** An element on the right of each diff's file header ("Viewed"). */
  renderHeaderMetadata?: (fileDiff: FileDiffMetadata) => HTMLElement | undefined
}>()
const emit = defineEmits<{ select: [selection: CodeViewLineSelection | null] }>()

const theme = useTheme()
let view: CodeView<A> | undefined

// ponytail: highlighting on the main thread; @pierre/diffs/worker if big diffs make the page stutter.
function options(): CodeViewOptions<A, undefined> {
  return {
    theme: { light: 'pierre-light', dark: 'pierre-dark' },
    // The code on the page's own surface, not the theme's pure white or near-black. Inside the shadow root, in its
    // last layer; Vuetify's --v-theme-* custom properties reach in.
    unsafeCSS: ':host { --diffs-light-bg: rgb(var(--v-theme-surface)); --diffs-dark-bg: rgb(var(--v-theme-surface)); }',
    themeType: theme.current.value.dark ? 'dark' : 'light',
    diffStyle: props.diffStyle ?? 'split',
    stickyHeaders: true,
    enableLineSelection: true,
    onSelectedLinesChange: selection => emit('select', selection),
    ...(props.renderAnnotation && {
      renderAnnotation: (annotation: DiffLineAnnotation<A>, ...rest: unknown[]) => props.renderAnnotation!(annotation, (rest.at(-1) as { item: { id: string } }).item.id),
    }),
    ...(props.renderHeaderMetadata && { renderHeaderMetadata: (fileDiff: FileDiffMetadata) => props.renderHeaderMetadata!(fileDiff) }),
    ...(props.onGutterClick && {
      enableGutterUtility: true,
      onGutterUtilityClick: (range: SelectedLineRange, ...rest: unknown[]) => props.onGutterClick!(range, (rest.at(-1) as { item: { id: string } }).item.id),
    }),
  } as CodeViewOptions<A, undefined>
}

// Set up when the element arrives, not in onMounted: on a page's first load a .client component mounts its placeholder
// first, and onMounted runs before this element exists.
function bind(el: unknown) {
  if (!(el instanceof HTMLElement) || view)
    return
  view = new CodeView<A>(options())
  view.setup(el)
  view.setItems(props.items)
  const lines = props.selectedLines
  if (lines) {
    view.setSelectedLines(lines)
    view.scrollTo({ type: 'line', id: lines.id, lineNumber: lines.range.start, align: 'center' })
  }
}
watch(() => props.items, items => view?.setItems(items))
watch([() => theme.current.value.dark, () => props.diffStyle], () => view?.setOptions(options()))
watch(() => props.scrollTo, target => target && view?.scrollTo({ type: 'item', id: target.id, align: 'start' }))
onBeforeUnmount(() => view?.cleanUp())
</script>

<template>
  <div :ref="bind" class="code-view overflow-auto" />
</template>
