<script setup lang="ts">
import { mdiGithub, mdiGoogle, mdiShieldAccountOutline } from '@mdi/js'

// "Continue with GitHub" and the like, for the providers this server has an app for (NUXT_OAUTH_*). Plain links:
// the server sends the browser on to the provider.
const props = defineProps<{ next?: string }>()
const site = useSite()
const ICONS: Record<string, string> = { github: mdiGithub, google: mdiGoogle }
const href = (id: string) => `/api/auth/oauth/${id}${props.next && props.next !== '/' ? `?next=${encodeURIComponent(props.next)}` : ''}`
</script>

<template>
  <template v-if="site.oauth?.length">
    <div class="flex items-center gap-3 text-body-small text-medium-emphasis">
      <v-divider />or<v-divider />
    </div>
    <v-btn
      v-for="p in site.oauth" :key="p.id" :href="href(p.id)" :prepend-icon="ICONS[p.id] ?? mdiShieldAccountOutline" variant="outlined"
      size="large" :text="`Continue with ${p.name}`"
    />
  </template>
</template>
