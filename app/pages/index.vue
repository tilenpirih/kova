<script setup lang="ts">
import { mdiPlus, mdiSourceRepository } from '@mdi/js'

useHead({ title: 'Repositories' })
const user = useUser()
const { data: repos } = await useFetch('/api/repos')
</script>

<template>
  <div class="page-container py-8 flex flex-col gap-4">
    <div class="flex items-center gap-2">
      <h1 class="text-headline-small">
        {{ user ? 'Repositories' : 'Explore' }}
      </h1>
      <v-spacer />
      <v-btn v-if="user" to="/new" :prepend-icon="mdiPlus" color="primary" text="New repository" />
    </div>
    <repo-list v-if="repos?.length" :repos="repos" />
    <v-empty-state
      v-else :icon="mdiSourceRepository" headline="No repositories yet"
      :text="user ? 'Create one, or adopt repositories already on disk in Site administration.' : 'Sign in to see private repositories.'"
    />
  </div>
</template>
