<script setup lang="ts">
import type { Repo } from '#shared/types/git'

const props = defineProps<{ repo: Repo }>()
definePageMeta({ middleware: 'auth' })
useHead({ title: () => `${t('Time')} · ${props.repo.owner}/${props.repo.name}` })
</script>

<template>
  <div class="overflow-auto">
    <div class="page-container py-6">
      <time-report :repo="`${repo.owner}/${repo.name}`" />
    </div>
  </div>
</template>
