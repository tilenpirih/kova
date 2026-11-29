<script setup lang="ts">
import { mdiAlertCircleOutline, mdiCheckboxMarkedCircleOutline, mdiCodeTags, mdiCogOutline, mdiContentCopy, mdiHistory, mdiLockOutline, mdiSourceRepository, mdiTimerOutline, mdiViewColumnOutline } from '@mdi/js'

// A repo's header and tabs; the tab's page fills the rest of the window and scrolls inside itself.
const route = useRoute()
const owner = computed(() => String(route.params.owner))
const name = computed(() => String(route.params.repo))
const { data: repo, error } = await useFetch(() => `/api/repos/${owner.value}/${name.value}`)
if (error.value)
  throw createError({ statusCode: error.value.statusCode, statusMessage: error.value.statusMessage, fatal: true })
useHead({ title: () => `${owner.value}/${name.value}` })

// The tab from the route's name (owner-repo-commits-spec, owner-repo-issues-number …).
const TABS = ['issues', 'board', 'time', 'commits', 'settings']
const tab = computed(() => {
  const page = String(route.name).replace(/^owner-repo-?/, '').split('-')[0]!.replace(/^commit$/, 'commits')
  return TABS.includes(page) ? page : 'code'
})

// Clone over HTTP from the address the browser used (behind a proxy, the one it forwards).
const cloneUrl = computed(() => `${useRequestURL({ xForwardedHost: true, xForwardedProto: true }).origin}/${owner.value}/${name.value}.git`)
const { copy, copied } = useClipboard({ copiedDuring: 1500 })
const copyClone = () => copy(cloneUrl.value)
</script>

<template>
  <div v-if="repo" class="flex flex-col h-[calc(100dvh_-_var(--v-layout-top))]">
    <!-- Compact on phones: one line for the name and Clone, no description, the tabs scrolling sideways. -->
    <header class="hairline-b px-3 sm:px-4 pt-2 sm:pt-3 pb-2 flex flex-col gap-1">
      <div class="flex items-center gap-2 text-title-medium sm:text-title-large min-w-0">
        <v-icon :icon="mdiSourceRepository" size="20" class="text-medium-emphasis shrink-0" />
        <span class="flex items-center gap-1 min-w-0">
          <nuxt-link :to="`/${owner}`" class="text-medium-emphasis no-underline hover:underline truncate">{{ owner }}</nuxt-link>
          <span class="text-medium-emphasis">/</span>
          <nuxt-link :to="repoPath(owner, name)" class="text-on-surface no-underline truncate">{{ name }}</nuxt-link>
        </span>
        <v-chip v-if="repo.private" :prepend-icon="mdiLockOutline" size="small" variant="outlined" class="shrink-0 hidden sm:flex" text="Private" />
        <v-icon v-if="repo.private" :icon="mdiLockOutline" size="16" class="sm:hidden text-medium-emphasis" aria-label="Private" />
        <v-spacer />
        <v-menu :close-on-content-click="false">
          <template #activator="{ props }">
            <v-btn v-bind="props" :prepend-icon="mdiCodeTags" color="primary" variant="flat" size="small" class="shrink-0" aria-label="Clone">
              <span class="hidden sm:inline">Clone</span>
            </v-btn>
          </template>
          <v-card max-width="420" title="Clone over HTTP" subtitle="Sign in with your username and password, or an access token.">
            <div class="flex items-center gap-1 px-4 pb-4">
              <v-text-field :model-value="cloneUrl" readonly density="compact" hide-details class="font-code" @focus="($event.target as HTMLInputElement).select()" />
              <v-btn :icon="copied ? mdiCheckboxMarkedCircleOutline : mdiContentCopy" variant="text" aria-label="Copy clone URL" @click="copyClone" />
            </div>
          </v-card>
        </v-menu>
      </div>
      <p v-if="repo.description" class="hidden sm:block text-body-medium text-medium-emphasis truncate">
        {{ repo.description }}
      </p>
      <v-tabs :model-value="tab" inset density="compact" color="primary" class="self-start max-w-full mt-1">
        <v-tab value="code" :to="repoPath(owner, name)" :active="tab === 'code'" :prepend-icon="mdiCodeTags" text="Code" />
        <v-tab value="issues" :to="repoPath(owner, name, 'issues')" :active="tab === 'issues'" :prepend-icon="mdiAlertCircleOutline" text="Issues" />
        <v-tab value="board" :to="repoPath(owner, name, 'board')" :active="tab === 'board'" :prepend-icon="mdiViewColumnOutline" text="Board" />
        <v-tab v-if="repo.access !== 'read'" value="time" :to="repoPath(owner, name, 'time')" :active="tab === 'time'" :prepend-icon="mdiTimerOutline" text="Time" />
        <v-tab value="commits" :to="repoPath(owner, name, 'commits')" :active="tab === 'commits'" :prepend-icon="mdiHistory" text="Commits" />
        <v-tab v-if="repo.access === 'admin'" value="settings" :to="repoPath(owner, name, 'settings')" :active="tab === 'settings'" :prepend-icon="mdiCogOutline" text="Settings" />
      </v-tabs>
    </header>
    <nuxt-page :repo="repo" class="flex-1 min-h-0" />
  </div>
</template>
