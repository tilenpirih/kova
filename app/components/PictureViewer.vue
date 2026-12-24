<script setup lang="ts">
import { mdiChevronLeft, mdiChevronRight, mdiClose, mdiOpenInNew } from '@mdi/js'

// A picture in a comment, a README or a wiki page opened large with a click, and the others of the same text beside it
// (arrows). One in a link is the link's. Once in app.vue, for every page.
const pictures = shallowRef<{ src: string, alt: string }[]>([])
const at = ref(0)
const open = ref(false)
const actual = ref(false)
useEventListener(import.meta.client ? document : undefined, 'click', (e: MouseEvent) => {
  const img = e.target as HTMLImageElement
  const body = img.tagName === 'IMG' && !e.defaultPrevented ? img.closest('.markdown-body') : null
  // Badges and icons are as large as they get.
  if (!body || img.closest('a') || (img.naturalWidth <= img.clientWidth && img.clientWidth < 240))
    return
  const all = [...body.querySelectorAll<HTMLImageElement>('img')].filter(i => i === img || (!i.closest('a') && i.clientWidth >= 120))
  pictures.value = all.map(i => ({ src: i.currentSrc || i.src, alt: i.alt }))
  at.value = all.indexOf(img)
  actual.value = false
  open.value = true
})
const shown = computed(() => pictures.value[at.value])
function go(by: number) {
  at.value = (at.value + by + pictures.value.length) % pictures.value.length
  actual.value = false
}
onKeyStroke(['ArrowLeft', 'ArrowRight'], e => {
  if (open.value && pictures.value.length > 1)
    go(e.key === 'ArrowLeft' ? -1 : 1)
})
</script>

<template>
  <v-dialog v-model="open" fullscreen :aria-label="shown?.alt || t('Picture')" transition="fade-transition">
    <div v-if="shown" class="relative flex flex-col h-full text-white bg-black/86" @click.self="open = false">
      <div class="flex items-center gap-1 p-2">
        <span class="flex-1 min-w-0 truncate px-2 text-body-medium">{{ shown.alt }}<template v-if="pictures.length > 1"> · {{ at + 1 }}/{{ pictures.length }}</template></span>
        <!-- A diagram is a data: URL, which browsers open in no tab. -->
        <v-btn v-if="!shown.src.startsWith('data:')" :href="shown.src" target="_blank" :icon="mdiOpenInNew" variant="text" size="small" :aria-label="t('Open in a new tab')" :title="t('Open in a new tab')" />
        <v-btn :icon="mdiClose" variant="text" size="small" :aria-label="t('Close')" :title="t('Close')" @click="open = false" />
      </div>
      <div class="flex-1 min-h-0 flex overflow-auto p-4 pt-0" @click.self="open = false">
        <img :src="shown.src" :alt="shown.alt" class="picture m-auto" :class="actual ? 'cursor-zoom-out' : 'cursor-zoom-in max-w-full max-h-full'" @click="actual = !actual">
      </div>
      <template v-if="pictures.length > 1">
        <v-btn :icon="mdiChevronLeft" class="absolute left-3 top-1/2" size="small" :aria-label="t('Previous picture')" @click="go(-1)" />
        <v-btn :icon="mdiChevronRight" class="absolute right-3 top-1/2" size="small" :aria-label="t('Next picture')" @click="go(1)" />
      </template>
    </div>
  </v-dialog>
</template>
