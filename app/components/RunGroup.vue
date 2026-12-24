<script setup lang="ts">
// One run, or job, of a concurrency group at a time: which one this waits for, or which newer one took its place.
defineProps<{ of: { status: string, concurrency: string | null, queued: number, waitsFor: number | null, replacedBy: number | null }, runs: string }>()
</script>

<template>
  <p v-if="of.queued || (of.status === 'cancelled' && of.replacedBy)" class="text-body-medium">
    <i18n-t v-if="of.queued" keypath="One run of {group} at a time: it waits for {run}.">
      <template #group>
        <code>{{ of.concurrency }}</code>
      </template>
      <template #run>
        <nuxt-link :to="`${runs}/${of.waitsFor}`" class="text-primary">#{{ of.waitsFor }}</nuxt-link>
      </template>
    </i18n-t>
    <i18n-t v-else keypath="Cancelled for a newer run of {group}: {run}.">
      <template #group>
        <code>{{ of.concurrency }}</code>
      </template>
      <template #run>
        <nuxt-link :to="`${runs}/${of.replacedBy}`" class="text-primary">#{{ of.replacedBy }}</nuxt-link>
      </template>
    </i18n-t>
  </p>
</template>
