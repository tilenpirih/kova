<script setup lang="ts">
// A list's pages (?page=, from 1), shown when there's more than one. Another page scrolls back to the list's top, and
// Back returns to the one before.
defineProps<{ pages: number }>()
const route = useRoute()
const router = useRouter()
const { xs } = useDisplay()
const page = computed(() => Math.max(1, Math.trunc(Number(route.query.page)) || 1))
const el = ref<HTMLElement>()
function go(p: number) {
  router.push({ path: route.path, query: { ...route.query, page: p > 1 ? String(p) : undefined } })
  ;(el.value?.closest('.overflow-auto') ?? window).scrollTo({ top: 0 })
}
</script>

<template>
  <div ref="el">
    <v-pagination
      v-if="pages > 1" :model-value="page" :length="pages" :total-visible="xs ? 3 : 7" density="comfortable" class="max-sm:[&_li]:mx-0.5"
      @update:model-value="go"
    />
  </div>
</template>
