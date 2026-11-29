<script setup lang="ts">
import type { GitStatusEntry } from '@pierre/trees'
import type { TreeMenuItem } from './TreeMenu.vue'
import { FileTree } from '@pierre/trees'
import { render } from 'vue'
import TreeMenu from './TreeMenu.vue'

// @pierre/trees' vanilla FileTree. Paths are files; a directory's id ends in '/' (as `selected` and `select` use them).
// With `menu`, rows have a context menu (right click, or the "…" on a row) of what it returns for that row.
const props = defineProps<{
  paths: string[]
  selected?: string
  gitStatus?: GitStatusEntry[]
  expanded?: boolean
  menu?: (item: { kind: 'file' | 'directory', path: string }) => TreeMenuItem[]
}>()
const emit = defineEmits<{ select: [id: string], action: [action: string, item: { kind: 'file' | 'directory', path: string }] }>()
const appContext = getCurrentInstance()!.appContext
// The open menu's element, unmounted when it closes.
let menuEl: HTMLElement | undefined
function closeMenu() {
  if (menuEl)
    render(null, menuEl)
  menuEl = undefined
}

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
    ...(props.menu && {
      composition: {
        contextMenu: {
          enabled: true,
          triggerMode: 'both',
          render: (item, context) => {
            closeMenu()
            const el = menuEl = document.createElement('div')
            const vnode = h(TreeMenu, {
              items: props.menu!({ kind: item.kind, path: item.path }),
              onPick: (action: string) => {
                context.close()
                emit('action', action, { kind: item.kind, path: item.path })
              },
            })
            vnode.appContext = appContext
            render(vnode, el)
            return el
          },
          onClose: closeMenu,
        },
      },
    }),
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
onBeforeUnmount(() => {
  closeMenu()
  tree?.cleanUp()
})
</script>

<template>
  <div :ref="bind" class="repo-tree" />
</template>
