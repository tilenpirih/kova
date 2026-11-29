<script setup lang="ts">
import type { IssueComment } from '#shared/types/issues'

// Comments on one line of a pull request's diff, drawn under that line by CodeView (CommitDiff mounts it there), and
// the box for a new one. Getters, not values: it's mounted once and follows the page's data as it changes.
const props = defineProps<{ comments: () => IssueComment[], composing: () => boolean, canComment: boolean, headSha: () => string | null }>()
const emit = defineEmits<{ submit: [body: string], reply: [], cancel: [] }>()
const text = ref('')
const busy = ref(false)
async function send() {
  busy.value = true
  emit('submit', text.value)
}
// The page clears `composing` when it saved: start empty again.
watch(props.composing, now => {
  if (!now) {
    text.value = ''
    busy.value = false
  }
})
</script>

<template>
  <div class="diff-thread font-body">
    <div v-for="c in comments()" :key="c.id" class="flex flex-col gap-1 px-3 py-2 hairline-b">
      <div class="flex items-center gap-2 text-body-small">
        <user-avatar v-if="c.author" :name="c.author" :size="20" />
        <b>{{ c.author ?? 'Someone' }}</b>
        <span class="text-medium-emphasis" :title="fullDate(c.createdAt)">{{ timeAgo(c.createdAt) }}</span>
        <v-chip v-if="c.commitSha && headSha() && c.commitSha !== headSha()" size="x-small" variant="outlined" text="Outdated" />
      </div>
      <!-- eslint-disable-next-line vue/no-v-html -- sanitized on the server (server/utils/markdown.ts) -->
      <div class="markdown-body text-body-medium" v-html="c.html" />
    </div>
    <div v-if="composing()" class="flex flex-col gap-2 p-3">
      <v-textarea
        v-model="text" placeholder="Comment on this line (markdown)" rows="3" auto-grow hide-details autofocus density="compact"
        @keydown.ctrl.enter="text.trim() && send()" @keydown.meta.enter="text.trim() && send()"
      />
      <div class="flex justify-end gap-2">
        <v-btn variant="text" size="small" text="Cancel" @click="emit('cancel')" />
        <v-btn color="primary" size="small" :loading="busy" :disabled="!text.trim()" text="Comment" @click="send" />
      </div>
    </div>
    <div v-else-if="canComment && comments().length" class="px-3 py-2">
      <v-btn variant="text" size="small" text="Reply" @click="emit('reply')" />
    </div>
  </div>
</template>
