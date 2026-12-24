<script setup lang="ts">
// Settings in parts, one on screen at a time: a list of them beside it (above it on a phone), the part in the URL
// (?tab=), so it can be linked to. The slot gets the part's `value`.
const props = defineProps<{ sections: { value: string, title: string, icon: string }[], label: string }>()

const route = useRoute()
const section = computed(() => props.sections.find(s => s.value === route.query.tab)?.value ?? props.sections[0]!.value)
const list = ref<HTMLElement>()
// On a phone the list scrolls sideways: the current one in view, also on a page opened by its link.
watch([section, list], () => {
  const el = list.value
  const on = el?.querySelector<HTMLElement>('[aria-current]')
  if (el && on && el.scrollWidth > el.clientWidth)
    el.scrollLeft = on.offsetLeft - (el.clientWidth - on.offsetWidth) / 2
}, { flush: 'post' })
</script>

<template>
  <div class="grid gap-6 md:grid-cols-[13rem_minmax(0,1fr)]">
    <nav ref="list" class="sections relative flex md:flex-col gap-1 overflow-x-auto -mx-4 px-4 md:mx-0 md:px-0 md:self-start md:sticky md:top-4" :aria-label="label">
      <!-- Another part starts without this one's filters and page. -->
      <nuxt-link
        v-for="s in sections" :key="s.value" :to="{ path: route.path, query: { tab: s.value } }" replace class="text-label-large" :class="{ on: section === s.value }"
        :aria-current="section === s.value ? 'page' : undefined"
      >
        <v-icon :icon="s.icon" size="18" />{{ s.title }}
      </nuxt-link>
    </nav>
    <div class="flex flex-col gap-6 min-w-0">
      <slot :section="section" />
    </div>
  </div>
</template>

<style scoped>
.sections {
  scrollbar-width: none;
}
.sections a {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 8px 12px;
  border-radius: 8px;
  color: inherit;
  text-decoration: none;
  white-space: nowrap;
}
.sections a:hover {
  background: rgba(var(--v-theme-on-surface), var(--v-hover-opacity));
}
.sections a.on {
  background: rgb(var(--v-theme-secondary-container));
  color: rgb(var(--v-theme-on-secondary-container));
}
</style>
