<script setup lang="ts">
import type { GitStatusEntry } from '@pierre/trees'
import { FileTree } from '@pierre/trees'

// @pierre/trees' vanilla FileTree. Paths are files; a directory's id ends in '/' (as `selected` and `select` use them).
const props = defineProps<{ paths: string[], selected?: string, gitStatus?: GitStatusEntry[], expanded?: boolean }>()
const emit = defineEmits<{ select: [id: string] }>()

let tree: FileTree | undefined

/** 'a/b/c.ts' → ['a/', 'a/b/']. */
const ancestors = (id: string) => id.split('/').slice(0, -1).filter(Boolean).map((_, i, parts) => `${parts.slice(0, i + 1).join('/')}/`)

function reveal(id: string | undefined) {
  if (!tree || !id || tree.getSelectedPaths().includes(id))
    return
  for (const dir of ancestors(id)) {
    const item = tree.getItem(dir)
    if (item && 'expand' in item)
      item.expand()
  }
  for (const old of tree.getSelectedPaths())
    tree.getItem(old)?.deselect()
  tree.getItem(id)?.select()
  tree.scrollToPath(id, { focus: false })
}

// Set up when the element arrives, not in onMounted (see CodeView.client.vue).
function bind(el: unknown) {
  if (!(el instanceof HTMLElement) || tree)
    return
  tree = new FileTree({
    paths: props.paths,
    flattenEmptyDirectories: true,
    search: true,
    initialExpansion: props.expanded ? 'open' : 'closed',
    initialExpandedPaths: props.selected ? ancestors(props.selected) : [],
    initialSelectedPaths: props.selected ? [props.selected] : [],
    gitStatus: props.gitStatus,
    onSelectionChange: ids => {
      const id = ids.at(-1)
      if (id && id !== props.selected)
        emit('select', id)
    },
  })
  tree.render({ containerWrapper: el })
  if (props.selected)
    tree.scrollToPath(props.selected, { focus: false })
}
watch(() => props.paths, paths => {
  tree?.resetPaths(paths)
  reveal(props.selected)
})
watch(() => props.selected, reveal)
watch(() => props.gitStatus, status => tree?.setGitStatus(status))
onBeforeUnmount(() => tree?.cleanUp())
</script>

<template>
  <div :ref="bind" class="repo-tree" />
</template>
