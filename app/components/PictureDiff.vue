<script setup lang="ts">
import { mdiClose, mdiUnfoldMoreVertical } from '@mdi/js'

// A picture before and after a change: side by side, or one over the other with a line to drag between them.
const props = defineProps<{ name: string, before?: string, after?: string }>()
const emit = defineEmits<{ close: [] }>()

const open = ref(true)
const mode = ref<'side' | 'swipe'>('side')
const swipe = ref(50)
const { mobile } = useDisplay()

interface Picture { url: string, bytes: number, width?: number, height?: number }
const pictures = reactive<{ before?: Picture, after?: Picture }>({})
const failed = ref<unknown>()
// Fetched, not just an <img>: its size in bytes is half of what one compares.
onMounted(async () => {
  try {
    await Promise.all((['before', 'after'] as const).map(async side => {
      if (!props[side])
        return
      const blob = await $fetch<Blob>(props[side], { responseType: 'blob' })
      pictures[side] = { url: URL.createObjectURL(blob), bytes: blob.size }
    }))
  }
  catch (e) {
    failed.value = e
  }
})
onBeforeUnmount(() => Object.values(pictures).forEach(p => p && URL.revokeObjectURL(p.url)))
const sides = computed(() => [
  { side: 'before' as const, title: t('Before'), picture: pictures.before },
  { side: 'after' as const, title: t('After'), picture: pictures.after },
].filter(s => props[s.side]))
const both = computed(() => pictures.before && pictures.after)
function measure(side: 'before' | 'after', e: Event) {
  const { naturalWidth, naturalHeight } = e.target as HTMLImageElement
  Object.assign(pictures[side]!, { width: naturalWidth, height: naturalHeight })
}
// The line follows a press or a drag anywhere on the picture; the slider under it is for the keyboard.
function slide(e: PointerEvent) {
  const box = (e.currentTarget as HTMLElement).getBoundingClientRect()
  swipe.value = Math.min(100, Math.max(0, (e.clientX - box.left) / box.width * 100))
}
function grab(e: PointerEvent) {
  (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
  slide(e)
}
const about = (p: Picture) => [p.width && `${p.width} × ${p.height}`, formatBytes(p.bytes)].filter(Boolean).join(' · ')
</script>

<template>
  <v-dialog v-model="open" max-width="1200" :fullscreen="mobile" @after-leave="emit('close')">
    <v-card>
      <div class="flex flex-wrap items-center gap-2 pl-4 pr-2 py-2 hairline-b">
        <span class="flex-1 min-w-0 font-code text-body-medium truncate" :title="name">{{ name }}</span>
        <v-btn-toggle v-if="both" v-model="mode" class="order-last sm:order-none" mandatory density="compact" variant="outlined" divided color="primary">
          <v-btn value="side" size="small" :text="t('Side by side')" />
          <v-btn value="swipe" size="small" :text="t('Swipe')" />
        </v-btn-toggle>
        <v-btn :icon="mdiClose" variant="text" size="small" :aria-label="t('Close')" @click="open = false" />
      </div>
      <v-alert v-if="failed" type="error" variant="tonal" class="m-4" :text="errorMessage(failed)" />
      <div v-else-if="both && mode === 'swipe'" class="p-4 flex flex-col items-center gap-2 overflow-auto">
        <div
          class="picture relative cursor-ew-resize touch-pan-y select-none"
          @pointerdown.left="grab" @pointermove="$event.buttons === 1 && slide($event)"
        >
          <img :src="pictures.before!.url" :alt="t('Before')" draggable="false" class="block max-w-full max-h-[65dvh]" :style="{ clipPath: `inset(0 ${100 - swipe}% 0 0)` }">
          <img :src="pictures.after!.url" :alt="t('After')" draggable="false" class="absolute inset-0 size-full object-fill" :style="{ clipPath: `inset(0 0 0 ${swipe}%)` }">
          <span class="absolute inset-y-0 w-0.5 -ml-px bg-primary pointer-events-none" :style="{ left: `${swipe}%` }">
            <v-icon :icon="mdiUnfoldMoreVertical" size="20" class="absolute top-1/2 left-1/2 -translate-1/2 box-content! p-1.5 rounded-full bg-primary text-on-primary" />
          </span>
        </div>
        <div class="flex items-center gap-3 w-full max-w-md text-label-large text-medium-emphasis">
          {{ t('Before') }}
          <v-slider v-model="swipe" hide-details density="compact" color="primary" :min="0" :max="100" :aria-label="t('How much of each shows')" />
          {{ t('After') }}
        </div>
      </div>
      <div v-else class="p-4 grid gap-4 overflow-auto" :class="{ 'sm:grid-cols-2': sides.length > 1 }">
        <figure v-for="{ side, title, picture } in sides" :key="side" class="m-0 flex flex-col items-center gap-2 min-w-0">
          <img v-if="picture" :src="picture.url" :alt="title" class="picture max-w-full max-h-[65dvh]" @load="measure(side, $event)">
          <v-progress-circular v-else indeterminate class="my-12" />
          <figcaption class="text-body-small flex flex-wrap justify-center gap-x-2">
            <b :class="side === 'before' ? 'text-error' : 'text-success'">{{ title }}</b>
            <span v-if="picture" class="text-medium-emphasis">{{ about(picture) }}</span>
          </figcaption>
        </figure>
      </div>
    </v-card>
  </v-dialog>
</template>
