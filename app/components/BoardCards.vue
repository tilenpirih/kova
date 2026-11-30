<script setup lang="ts" generic="T">
// A board column's scroller, windowed: only the cards within a screen of the view are rendered and padding stands in
// for the rest, so a column of thousands renders, scrolls and drags like one of twenty. The slot is one element (the
// page's TransitionGroup, its v-for straight inside, as SSR hydration wants) that renders `items` with `style` (the
// padding); `end`: the last card is among them. Heights are measured as cards render (ResizeObserver) and kept by
// key, so a card that moves keeps its own; cards not seen yet count as the first ones' average. Each card's element
// carries `data-key` (useDragSort's); `data-offset` tells useDragSort how many of the other cards come before the
// first shown.
const props = defineProps<{
  /**
   * A getter, read here: had the page read it, every move of the gap would render the page and with it every column
   * (inside a TransitionGroup Vue diffs in full). This way only a column whose cards change renders.
   */
  items: () => T[]
  itemKey: (item: T) => string
  /** The dragged card's key: shown among the items, but not one of the others `data-offset` counts. */
  dragged?: string
}>()
defineSlots<{ default: (props: { items: T[], style: Record<string, string>, end: boolean }) => unknown }>()
const list = computed(() => props.items())

const scroller = useTemplateRef<HTMLElement>('scroller')
const { height } = useElementSize(scroller, undefined, { box: 'border-box' })
const top = shallowRef(0)
const sizes = shallowRef(new Map<string, number>())
let gap = 8
// Fixed once known: an average that moved with each card measured would move the thousands above the view with it,
// and the whole window would jump (and slide) on every scroll.
let guess: number | undefined

/** Where each card starts below the top padding, and (last) where the list ends. */
const starts = computed(() => {
  const out = [0]
  for (const item of list.value)
    out.push(out.at(-1)! + (sizes.value.get(props.itemKey(item)) ?? guess ?? 96) + gap)
  return out
})
// The rendered cards, [start, end): within a screen above and below the view (unmeasured, the server's: 1000 px).
// Numbers, so a scroll that keeps them renders nothing.
// ponytail: linear scans per scroll, fine to ~100k cards; a binary search past that.
const view = computed(() => height.value || 1000)
const start = computed(() => {
  const first = starts.value.findIndex(y => y > top.value - view.value)
  return first < 0 ? list.value.length : Math.max(0, first - 1)
})
const end = computed(() => {
  const last = starts.value.findIndex(y => y >= top.value + 2 * view.value)
  return Math.max(start.value, last < 0 ? list.value.length : last)
})
const offset = computed(() => {
  const at = props.dragged ? list.value.findIndex(i => props.itemKey(i) === props.dragged) : -1
  return at >= 0 && at < start.value ? start.value - 1 : start.value
})

let observer: ResizeObserver | undefined
const watched = new Set<HTMLElement>()
function observe() {
  for (const card of watched) {
    if (!card.isConnected) {
      observer!.unobserve(card)
      watched.delete(card)
    }
  }
  for (const card of scroller.value!.firstElementChild!.children as HTMLCollectionOf<HTMLElement>) {
    if (card.dataset.key && !watched.has(card)) {
      observer!.observe(card)
      watched.add(card)
    }
  }
}
onMounted(() => {
  gap = Number.parseFloat(getComputedStyle(scroller.value!.firstElementChild!).rowGap) || 0
  observer = new ResizeObserver(entries => {
    let changed = false
    for (const { target, borderBoxSize } of entries) {
      const key = (target as HTMLElement).dataset.key!
      const h = borderBoxSize[0]?.blockSize
      if (h && sizes.value.get(key) !== h) {
        sizes.value.set(key, h)
        changed = true
      }
    }
    if (changed) {
      guess ??= [...sizes.value.values()].reduce((a, b) => a + b) / sizes.value.size
      triggerRef(sizes)
    }
  })
  observe()
})
onUpdated(observe)
onBeforeUnmount(() => observer?.disconnect())
</script>

<template>
  <div ref="scroller" class="overflow-y-auto" :data-offset="offset" @scroll.passive="top = scroller!.scrollTop">
    <!--
      The padding goes inside, not on the scroller: a box is never shorter than its own padding. The rest is a min-height,
      not padding below: a layout read mid-patch, before the new padding is in, would find the list shorter for that
      moment and pull the scroll up.
    -->
    <slot
      :items="list.slice(start, end)" :end="end === list.length"
      :style="{ boxSizing: 'border-box', paddingTop: `${starts[start]}px`, paddingBottom: '0.5rem', minHeight: `calc(${starts.at(-1)}px + 0.5rem)` }"
    />
  </div>
</template>
