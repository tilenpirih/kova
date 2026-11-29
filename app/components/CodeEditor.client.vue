<script setup lang="ts">
import { File } from '@pierre/diffs'
import { Editor } from '@pierre/diffs/edit'

// A file to edit: @pierre/diffs' File with its Editor attached, highlighted by the file's name in Vuetify's light or
// dark theme. v-model is the text.
const props = defineProps<{ name: string }>()
const text = defineModel<string>({ required: true })
const theme = useTheme()

let file: File<undefined, undefined> | undefined
let editor: Editor<'file'> | undefined
function options() {
  return {
    theme: { light: 'pierre-light', dark: 'pierre-dark' },
    themeType: theme.current.value.dark ? 'dark' as const : 'light' as const,
    disableFileHeader: true,
    // Lets the editor reuse the highlighted DOM instead of re-rendering the file on every change.
    useTokenTransformer: true,
    unsafeCSS: ':host { --diffs-light-bg: rgb(var(--v-theme-surface)); --diffs-dark-bg: rgb(var(--v-theme-surface)); }',
  }
}

// In a function ref, not onMounted (CLAUDE.md).
function bind(el: unknown) {
  if (!(el instanceof HTMLElement) || file)
    return
  file = new File(options())
  editor = new Editor('file', { onChange: () => text.value = editor!.getText() })
  file.render({ file: { name: props.name || 'file.txt', contents: text.value }, containerWrapper: el })
  editor.edit(file)
}
watch(() => theme.current.value.dark, () => file?.setOptions(options()))
onBeforeUnmount(() => {
  editor?.cleanUp?.()
  file?.cleanUp()
})
</script>

<template>
  <div :ref="bind" class="code-view overflow-auto" />
</template>
