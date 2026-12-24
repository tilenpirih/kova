<script setup lang="ts">
import { mdiAlertOutline, mdiBullhornOutline, mdiClose } from '@mdi/js'

// The admin's line at the top of every page (Site administration → General), until this browser puts it away. One line,
// in the layout: pages that fill the window make room for it. A long one opens whole. `order`: over the app bar, which
// the server's render doesn't tell from where it stands in app.vue.
const site = useSite()
const seen = useCookie('announcement', { maxAge: 365 * 86_400 })
const shown = computed(() => site.value.announcement && site.value.announcement.id !== seen.value ? site.value.announcement : null)
const whole = ref(false)
</script>

<template>
  <v-system-bar v-if="shown" :order="-1" :height="40" :color="shown.kind === 'warning' ? 'warning' : 'primary'" class="justify-start gap-2 text-start" role="status">
    <v-icon :icon="shown.kind === 'warning' ? mdiAlertOutline : mdiBullhornOutline" size="18" />
    <!-- eslint-disable-next-line vue/no-v-html -- sanitized on the server (server/utils/markdown.ts) -->
    <div class="flex-1 min-w-0 truncate cursor-pointer text-body-medium [&_p]:inline [&_p]:m-0 [&_a]:text-inherit" @click="whole = !($event.target as Element).closest('a')" v-html="shown.html" />
    <button type="button" class="round-button" :aria-label="t('Put it away')" :title="t('Put it away')" @click="seen = shown.id">
      <v-icon :icon="mdiClose" size="18" />
    </button>
    <v-dialog v-model="whole" max-width="560">
      <v-card :title="t('Announcement')">
        <v-card-text>
          <!-- eslint-disable-next-line vue/no-v-html -- sanitized on the server (server/utils/markdown.ts) -->
          <div class="markdown-body" v-html="shown.html" />
        </v-card-text>
        <v-card-actions>
          <v-spacer />
          <v-btn :text="t('Close')" @click="whole = false" />
        </v-card-actions>
      </v-card>
    </v-dialog>
  </v-system-bar>
</template>
