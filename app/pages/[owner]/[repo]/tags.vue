<script setup lang="ts">
import type { Repo } from '#shared/types/git'

// /owner/repo/tags
defineProps<{ repo: Repo }>()
</script>

<template>
  <repo-refs :repo="repo" kind="tag" />
</template>
