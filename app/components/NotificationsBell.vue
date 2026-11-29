<script setup lang="ts">
import { mdiBell, mdiBellOutline } from '@mdi/js'

// The bell in the app bar, with how many notifications are unread. Checked on every page change, every minute, and
// when the tab comes back into view.
const { data, refresh } = await useFetch('/api/notifications/count', { key: 'notifications-count', default: () => ({ unread: 0 }) })
const route = useRoute()
watch(() => route.fullPath, () => refresh())
const visibility = useDocumentVisibility()
useIntervalFn(() => visibility.value === 'visible' && refresh(), 60_000)
watch(visibility, v => v === 'visible' && refresh())
const label = computed(() => data.value.unread ? `Notifications, ${data.value.unread} unread` : 'Notifications')
</script>

<template>
  <v-btn to="/notifications" :aria-label="label" :title="label">
    <v-badge :model-value="data.unread > 0" :content="data.unread > 99 ? '99+' : data.unread" color="primary" floating>
      <v-icon :icon="data.unread ? mdiBell : mdiBellOutline" />
    </v-badge>
  </v-btn>
</template>
