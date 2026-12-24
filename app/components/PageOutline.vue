<script setup lang="ts">
import { mdiTableOfContents } from '@mdi/js'

// The headings of a rendered Markdown page (server/utils/markdown.ts gives them their ids), to jump to; nothing for a
// page with fewer than three. `label` writes the button's name beside its icon.
const props = defineProps<{ html: string, label?: boolean }>()

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', nbsp: ' ' }
const plain = (html: string) => html.replace(/<[^>]*>/g, '').replace(/&#(x?)([\da-f]+);/gi, (_, hex, code) => String.fromCodePoint(Number.parseInt(code, hex ? 16 : 10))).replace(/&([a-z]+);/g, (all, name) => ENTITIES[name] ?? all).trim()
const headings = computed(() => {
  const all = [...props.html.matchAll(/<h([1-6])[^>]* id="([^"]+)"[^>]*>(.*?)<\/h\1>/gs)].map(([, level, id, inner]) => ({ level: Number(level), id: id!, text: plain(inner!) })).filter(h => h.text)
  // The title of the page isn't a part of it, if it's the only one at its level.
  const parts = all.filter(h => h.level === 1).length === 1 && all[0]?.level === 1 ? all.slice(1) : all
  const top = Math.min(...parts.map(h => h.level))
  return parts.map(h => ({ ...h, depth: Math.min(h.level - top, 3) }))
})
</script>

<template>
  <v-menu v-if="headings.length > 2" location="bottom end" max-width="360">
    <template #activator="{ props: menu }">
      <v-btn v-if="label" v-bind="menu" :prepend-icon="mdiTableOfContents" variant="text" :text="t('Contents')" />
      <v-btn v-else v-bind="menu" :icon="mdiTableOfContents" size="small" variant="text" :aria-label="t('Contents')" :title="t('Contents')" />
    </template>
    <v-list density="compact" max-height="60dvh" :aria-label="t('Contents')">
      <v-list-item v-for="h in headings" :key="h.id" :href="`#${h.id}`" :title="h.text" :style="{ paddingInlineStart: `${1 + h.depth}rem` }" :class="{ 'text-medium-emphasis': h.depth }" />
    </v-list>
  </v-menu>
</template>
