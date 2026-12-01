<script setup lang="ts">
// A user's or organization's page (a subgroup's is at /acme/platform: app/pages/[owner]/[repo].vue).
const route = useRoute()
</script>

<template>
  <owner-profile :key="String(route.params.owner)" :name="String(route.params.owner)" />
</template>
