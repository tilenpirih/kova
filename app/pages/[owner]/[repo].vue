<script setup lang="ts">
import { mdiCodeTags, mdiHistory, mdiSourceRepository } from '@mdi/js'

// A repo's header and tabs; the tab's page fills the rest of the window and scrolls inside itself.
const route = useRoute()
const owner = computed(() => String(route.params.owner))
const name = computed(() => String(route.params.repo))
const { data: repo, error } = await useFetch(() => `/api/repos/${owner.value}/${name.value}`)
if (error.value)
  throw createError({ statusCode: error.value.statusCode, statusMessage: error.value.statusMessage, fatal: true })
useHead({ title: () => `${owner.value}/${name.value}` })

const tab = computed(() => String(route.name).includes('commit') ? 'commits' : 'code')
</script>

<template>
  <div v-if="repo" class="flex flex-col h-[calc(100dvh_-_var(--v-layout-top))]">
    <header class="hairline-b px-4 pt-3 flex flex-col gap-1">
      <div class="flex items-center gap-2 text-title-large">
        <v-icon :icon="mdiSourceRepository" size="20" class="text-medium-emphasis" />
        <span class="text-medium-emphasis">{{ owner }}</span>
        <span class="text-medium-emphasis">/</span>
        <nuxt-link :to="repoPath(owner, name)" class="text-on-surface no-underline">
          {{ name }}
        </nuxt-link>
      </div>
      <p v-if="repo.description" class="text-body-medium text-medium-emphasis">
        {{ repo.description }}
      </p>
      <v-tabs :model-value="tab" density="compact" color="primary">
        <v-tab value="code" :to="repoPath(owner, name)" :active="tab === 'code'" :prepend-icon="mdiCodeTags" text="Code" />
        <v-tab value="commits" :to="repoPath(owner, name, 'commits')" :active="tab === 'commits'" :prepend-icon="mdiHistory" text="Commits" />
      </v-tabs>
    </header>
    <nuxt-page :repo="repo" class="flex-1 min-h-0" />
  </div>
</template>
