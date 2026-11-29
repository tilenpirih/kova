<script setup lang="ts">
import { mdiSourceRepository } from '@mdi/js'

useHead({ title: 'Repositories' })
</script>

<template>
  <div class="page-container py-8">
    <v-empty-state :icon="mdiSourceRepository" headline="No repositories yet" text="Phase 1 of docs/plan.md lists the repositories in DATA_DIR/repos here." />
  </div>
</template>
