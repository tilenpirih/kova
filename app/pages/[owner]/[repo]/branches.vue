<script setup lang="ts">
import type { Repo } from '#shared/types/git'

// /owner/repo/branches
defineProps<{ repo: Repo }>()
</script>

<template>
  <repo-refs :repo="repo" kind="branch" />
</template>
