<script setup lang="ts">
import { mdiGithub, mdiGoogle, mdiShieldAccountOutline } from '@mdi/js'

// "Continue with GitHub" and the like, for the providers this server has an app for (NUXT_OAUTH_*). Plain links:
// the server sends the browser on to the provider.
// `invite`: an invite's token, taken up with that account.
const props = defineProps<{ next?: string, invite?: string }>()

const site = useSite()
const ICONS: Record<string, string> = { github: mdiGithub, google: mdiGoogle }
function href(id: string) {
  const query = new URLSearchParams({ ...(props.next && props.next !== '/' && { next: props.next }), ...(props.invite && { invite: props.invite }) }).toString()
  return `/api/auth/oauth/${id}${query ? `?${query}` : ''}`
}
</script>

<template>
  <template v-if="site.oauth?.length">
    <div class="flex items-center gap-3 text-body-small text-medium-emphasis">
      <hr class="divider">{{ t('or') }}<hr class="divider">
    </div>
    <app-btn
      v-for="p in site.oauth" :key="p.id" :href="href(p.id)" :prepend-icon="ICONS[p.id] ?? mdiShieldAccountOutline" variant="outlined"
      size="large" :text="t('Continue with {name}', { name: p.name })"
    />
  </template>
</template>
