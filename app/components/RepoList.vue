<script setup lang="ts">
import type { RepoSummary } from '#shared/types/git'
import { mdiLockOutline, mdiSourceRepository, mdiStarOutline } from '@mdi/js'

defineProps<{ repos: RepoSummary[], hideOwner?: boolean }>()
</script>

<template>
  <app-card variant="outlined" class="border-outline-variant">
    <app-list class="py-0">
      <app-list-item v-for="r in repos" :key="`${r.owner}/${r.name}`" :to="repoPath(r.owner, r.name)" :prepend-icon="mdiSourceRepository" class="hairline-b py-2">
        <template #title>
          <span class="flex items-center gap-2 min-w-0">
            <span class="truncate">{{ hideOwner ? r.name : `${r.owner}/${r.name}` }}</span>
            <app-icon v-if="r.private" :icon="mdiLockOutline" size="14" class="text-medium-emphasis shrink-0" :aria-label="t('Private')" />
            <app-chip v-if="r.archived" size="x-small" variant="tonal" color="warning" class="shrink-0" :text="t('Archived')" />
          </span>
        </template>
        <template #subtitle>
          <span v-if="r.description" class="block truncate">{{ r.description }}</span>
          <span v-if="r.topics.length" class="flex flex-wrap gap-1 mt-1">
            <app-chip v-for="topic in r.topics" :key="topic" size="x-small" color="primary" variant="tonal" :text="topic" />
          </span>
          <!-- Phones: the date under the description, not beside the name. -->
          <span class="sm:hidden text-label-small" :title="fullDate(r.updatedAt)">{{ t('Updated {updatedAt}', { updatedAt: timeAgo(r.updatedAt) }) }}</span>
        </template>
        <template #append>
          <span v-if="r.stars" class="flex items-center gap-1 text-body-small text-medium-emphasis mr-4" :aria-label="t('{stars} stars', { stars: r.stars })">
            <app-icon :icon="mdiStarOutline" size="16" />{{ r.stars }}
          </span>
          <span class="hidden sm:inline text-body-small text-medium-emphasis whitespace-nowrap" :title="fullDate(r.updatedAt)">{{ t('Updated {updatedAt}', { updatedAt: timeAgo(r.updatedAt) }) }}</span>
        </template>
      </app-list-item>
    </app-list>
  </app-card>
</template>
