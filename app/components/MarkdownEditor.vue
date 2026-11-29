<script setup lang="ts">
// A textarea for issue and comment text, with a Preview tab rendered by the server as it will show.
const props = defineProps<{ owner: string, repo: string, placeholder?: string, rows?: number }>()
const text = defineModel<string>({ required: true })
const tab = ref('write')
const preview = ref('')
watch(tab, async t => {
  if (t === 'preview')
    preview.value = (await $fetch<{ html: string }>(`/api/repos/${props.owner}/${props.repo}/markdown`, { method: 'POST', body: { text: text.value } })).html
})
</script>

<template>
  <div class="border rounded-lg">
    <v-tabs v-model="tab" density="compact" color="primary">
      <v-tab value="write" text="Write" />
      <v-tab value="preview" text="Preview" />
    </v-tabs>
    <v-textarea
      v-if="tab === 'write'" v-model="text" :placeholder="placeholder ?? 'Markdown: **bold**, `code`, - lists, #12 for an issue, @name for a person'"
      :rows="rows ?? 6" auto-grow variant="plain" hide-details class="px-3"
    />
    <!-- eslint-disable-next-line vue/no-v-html -- sanitized on the server (server/utils/markdown.ts) -->
    <div v-else class="markdown-body px-4 py-3 min-h-24" v-html="preview || '<p>Nothing to preview</p>'" />
  </div>
</template>
