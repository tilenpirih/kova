<script setup lang="ts">
// The top of a list of issues or pull requests: how many are open and closed, each a link that shows those (?state=),
// and room for its filters; `start` goes before them.
const props = defineProps<{ counts?: { open: number, closed: number }, state: string, kind: 'issues' | 'pulls' }>()
const route = useRoute()
const states = computed(() => [
  { value: 'open', icon: props.kind === 'issues' ? 'i-mdiAlertCircleOutline' : 'i-mdiSourcePull', text: t('{count} Open', { count: props.counts?.open ?? 0 }) },
  { value: 'closed', icon: 'i-mdiCheck', text: t('{count} Closed', { count: props.counts?.closed ?? 0 }) },
])
</script>

<template>
  <div class="flex flex-wrap items-center gap-x-4 px-2 py-1 bg-surface-container-low hairline-b">
    <nav class="flex items-center gap-1" :aria-label="t('State')">
      <slot name="start" />
      <nuxt-link
        v-for="s in states" :key="s.value" :to="{ path: route.path, query: { ...route.query, page: undefined, state: s.value === 'open' ? undefined : s.value } }" replace
        class="inline-flex items-center gap-1.5 px-2 py-1.5 rounded-lg text-label-large no-underline whitespace-nowrap hover:bg-on-surface/4" :class="state === s.value ? 'text-on-surface' : 'text-medium-emphasis'" :aria-current="state === s.value ? 'page' : undefined"
      >
        <span class="size-4" :class="s.icon" />{{ s.text }}
      </nuxt-link>
    </nav>
    <!-- Scrolls sideways on phones, rather than taking three lines. -->
    <div v-if="$slots.default" class="flex items-center overflow-x-auto [scrollbar-width:none] max-w-full sm:ml-auto">
      <slot />
    </div>
  </div>
</template>
