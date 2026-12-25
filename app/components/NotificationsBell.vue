<script setup lang="ts">
import { mdiBell, mdiBellOutline } from '@mdi/js'

// The bell in the app bar, with how many notifications are unread. Checked on every page change, every minute, and
// when the tab comes back into view.
// Fetched in app.vue, under this key.
const { data } = useNuxtData<{ unread: number }>('notifications-count')
const refresh = () => refreshNuxtData('notifications-count')
const route = useRoute()
watch(() => route.fullPath, () => refresh())
const visibility = useDocumentVisibility()
useIntervalFn(() => visibility.value === 'visible' && refresh(), 60_000)
watch(visibility, v => v === 'visible' && refresh())
const unread = computed(() => data.value?.unread ?? 0)
const label = computed(() => unread.value ? t('Notifications, {count} unread', { count: unread.value }) : t('Notifications'))
</script>

<template>
  <!-- A round button cuts off what's outside its circle: "99+" lost its plus. -->
  <v-btn icon to="/notifications" class="overflow-visible [&>span]:rounded-full" :aria-label="label" :title="label">
    <v-badge :model-value="unread > 0" :content="unread > 99 ? '99+' : unread" color="primary">
      <v-icon :icon="unread ? mdiBell : mdiBellOutline" />
    </v-badge>
  </v-btn>
</template>
