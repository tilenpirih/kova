<script setup lang="ts">
import { mdiSourceRepository } from '@mdi/js'

useHead({ title: 'Repositories' })
const { data: repos } = await useFetch('/api/repos')
</script>

<template>
  <div class="page-container py-8 flex flex-col gap-4">
    <h1 class="text-headline-small">
      Repositories
    </h1>
    <v-card v-if="repos?.length" variant="outlined" class="border-outline-variant">
      <v-list>
        <v-list-item
          v-for="r in repos" :key="`${r.owner}/${r.name}`" :to="repoPath(r.owner, r.name)" :prepend-icon="mdiSourceRepository"
          :title="`${r.owner}/${r.name}`" :subtitle="r.description || undefined"
        >
          <template #append>
            <span class="text-body-small text-medium-emphasis" :title="r.updatedAt ? fullDate(r.updatedAt) : undefined">
              {{ r.updatedAt ? `Updated ${timeAgo(r.updatedAt)}` : 'Empty' }}
            </span>
          </template>
        </v-list-item>
      </v-list>
    </v-card>
    <v-empty-state
      v-else :icon="mdiSourceRepository" headline="No repositories yet"
      text="Bare repositories in <data>/repos/<owner>/<name>.git show up here. The data folder is ./data, or NUXT_DATA_DIR."
    />
  </div>
</template>
