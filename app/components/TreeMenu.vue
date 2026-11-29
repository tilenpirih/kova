<script setup lang="ts">
// The file tree's context menu (right click, or the row's "…"): RepoTree mounts it into the surface @pierre/trees
// positions. Items come from the page.
export interface TreeMenuItem { title: string, icon: string, action: string, danger?: boolean }
defineProps<{ items: TreeMenuItem[] }>()
const emit = defineEmits<{ pick: [action: string] }>()
</script>

<template>
  <v-card elevation="8" min-width="160" class="py-1" data-file-tree-context-menu-root="true">
    <v-list density="compact" class="py-0" slim>
      <v-list-item
        v-for="i in items" :key="i.action" :prepend-icon="i.icon" :title="i.title" :base-color="i.danger ? 'error' : undefined"
        @click="emit('pick', i.action)"
      />
    </v-list>
  </v-card>
</template>
