<script setup lang="ts">
import type { RepoSummary } from '#shared/types/git'
import { mdiLockOutline, mdiSourceRepository } from '@mdi/js'

defineProps<{ repos: RepoSummary[], showOwner?: boolean }>()
</script>

<template>
  <v-card variant="outlined" class="border-outline-variant">
    <v-list class="py-0">
      <v-list-item
        v-for="r in repos" :key="`${r.owner}/${r.name}`" :to="repoPath(r.owner, r.name)" :prepend-icon="mdiSourceRepository"
        :subtitle="r.description || undefined" class="hairline-b"
      >
        <template #title>
          <span class="flex items-center gap-2">
            {{ showOwner === false ? r.name : `${r.owner}/${r.name}` }}
            <v-chip v-if="r.private" :prepend-icon="mdiLockOutline" size="x-small" variant="outlined" text="Private" />
          </span>
        </template>
        <template #append>
          <span class="text-body-small text-medium-emphasis" :title="fullDate(r.updatedAt)">Updated {{ timeAgo(r.updatedAt) }}</span>
        </template>
      </v-list-item>
    </v-list>
  </v-card>
</template>
