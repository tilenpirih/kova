<script setup lang="ts">
import { File } from '@pierre/diffs'
import { Editor } from '@pierre/diffs/edit'

// A file to edit: @pierre/diffs' File with its Editor attached, highlighted by the file's name in Vuetify's light or
// dark theme. v-model is the text.
const props = defineProps<{ name: string }>()
const text = defineModel<string>({ required: true })
// The editor's tokenizer (themeType 'system' below) re-reads the page's color-scheme whenever <html>'s attributes
// change, and a Vuetify theme switch changes none: this one tells it.
useHead({ htmlAttrs: { 'data-theme': useTheme().name } })

let root: HTMLElement | undefined
let file: File<undefined, undefined> | undefined
let editor: Editor<'file'> | undefined

// The editor measures its font once, when it starts, so it starts only once its element is in the document. On a
// page's first load that is the function ref (onMounted runs before the element exists, CLAUDE.md); coming from
// another page it is onMounted, as the page is built detached until its data arrives (Suspense) and the function ref
// then measures nothing: the caret lands columns and rows away from the text.
function bind(el: unknown) {
  if (el instanceof HTMLElement)
    root = el
  start()
}
onMounted(start)
function start() {
  if (!root?.isConnected || file)
    return
  file = new File({
    theme: { light: 'pierre-light', dark: 'pierre-dark' },
    // Both themes' colours are rendered and layers.css picks one by Vuetify's theme (color-scheme), so switching it
    // re-renders nothing: re-rendering the file under an open editor (setOptions, setThemeType) drops edits, leaves
    // the old theme's colours and places the caret against rows that are gone.
    themeType: 'system',
    disableFileHeader: true,
    // Lets the editor reuse the highlighted DOM instead of re-rendering the file on every change.
    useTokenTransformer: true,
    unsafeCSS: ':host { --diffs-light-bg: rgb(var(--v-theme-surface)); --diffs-dark-bg: rgb(var(--v-theme-surface)); }',
  })
  editor = new Editor('file', { onChange: () => text.value = editor!.getText() })
  file.render({ file: { name: props.name || 'file.txt', contents: text.value }, containerWrapper: root })
  editor.edit(file)
}
onBeforeUnmount(() => {
  editor?.cleanUp?.()
  file?.cleanUp()
})
</script>

<template>
  <div :ref="bind" class="code-view overflow-auto" />
</template>
