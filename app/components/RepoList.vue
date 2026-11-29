<script setup lang="ts">
import type { RepoSummary } from '#shared/types/git'
import { mdiLockOutline, mdiSourceRepository } from '@mdi/js'

defineProps<{ repos: RepoSummary[], hideOwner?: boolean }>()
</script>

<template>
  <v-card variant="outlined" class="border-outline-variant">
    <v-list class="py-0">
      <v-list-item v-for="r in repos" :key="`${r.owner}/${r.name}`" :to="repoPath(r.owner, r.name)" :prepend-icon="mdiSourceRepository" class="hairline-b py-2">
        <template #title>
          <span class="flex items-center gap-2 min-w-0">
            <span class="truncate">{{ hideOwner ? r.name : `${r.owner}/${r.name}` }}</span>
            <v-icon v-if="r.private" :icon="mdiLockOutline" size="14" class="text-medium-emphasis shrink-0" aria-label="Private" />
          </span>
        </template>
        <template #subtitle>
          <span v-if="r.description" class="block truncate">{{ r.description }}</span>
          <!-- Phones: the date under the description, not beside the name. -->
          <span class="sm:hidden text-label-small" :title="fullDate(r.updatedAt)">Updated {{ timeAgo(r.updatedAt) }}</span>
        </template>
        <template #append>
          <span class="hidden sm:inline text-body-small text-medium-emphasis whitespace-nowrap" :title="fullDate(r.updatedAt)">Updated {{ timeAgo(r.updatedAt) }}</span>
        </template>
      </v-list-item>
    </v-list>
  </v-card>
</template>
