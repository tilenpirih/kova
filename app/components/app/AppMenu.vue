<script setup lang="ts">
import { usePopover } from '@vuetify/v0'

// Vuetify's VMenu on vuetify0's usePopover: the browser's popover (top layer, Escape and a click outside close it)
// placed by CSS anchor positioning. The content renders on first open, then stays; a click in it closes it unless
// close-on-content-click is false. The activator slot binds `props` onto a <button>: from the first open on it is the
// popover's native invoker, so a click on it toggles, and light dismiss leaves it alone.
// ponytail: no arrow-key moving between items as Vuetify's lists in menus had; Tab goes through them.
const props = withDefaults(defineProps<{
  location?: 'bottom' | 'bottom end' | 'bottom start' | 'top' | 'end' // i18n: positions
  closeOnContentClick?: boolean
  offset?: number
}>(), { location: 'bottom', closeOnContentClick: true, offset: 0 })
const open = defineModel<boolean>({ default: false })

const AREAS = { 'bottom': 'bottom', 'bottom end': 'bottom span-left', 'bottom start': 'bottom span-right', 'top': 'top', 'end': 'right span-bottom' } // i18n: positions
const popover = usePopover({ isOpen: open, positionArea: () => AREAS[props.location], positionTry: 'flip-block, flip-inline, flip-block flip-inline' })
const content = ref<HTMLElement>()
popover.attach(() => content.value)
const rendered = ref(false)
watch(open, value => {
  if (value)
    rendered.value = true
}, { immediate: true })

const activator = computed(() => ({
  'aria-haspopup': 'menu' as const,
  'aria-expanded': open.value,
  'aria-controls': popover.id,
  'popovertarget': rendered.value ? popover.id : undefined,
  'style': popover.anchorStyles.value,
  // Before the content exists there is no popover to target: the first click opens it. preventDefault, because the
  // content and popovertarget arrive before the click's default action, which would toggle the popover shut again.
  'onClick': rendered.value
    ? undefined
    : (e: MouseEvent) => {
        e.preventDefault()
        open.value = true
      },
}))

// Vuetify keeps a menu 12px inside the window; anchor positioning lets it reach the edge, so it moves over once shown.
// offsetLeft is its place without the shift (a transform), so measuring again starts from scratch.
watch(open, value => {
  const el = content.value
  if (!value || !el?.matches(':popover-open'))
    return
  const left = el.offsetLeft
  const shift = Math.max(12 - left, Math.min(0, document.documentElement.clientWidth - 12 - left - el.offsetWidth))
  el.style.translate = shift ? `${shift}px` : ''
}, { flush: 'post' })

// The gap to the activator: a margin, which the fallbacks flip with the side.
const style = computed(() => ({ ...popover.contentStyles.value, margin: props.location === 'top' ? `0 0 ${props.offset}px` : props.location === 'end' ? `0 0 0 ${props.offset}px` : `${props.offset}px 0 0` }))

function onContentClick() {
  if (props.closeOnContentClick)
    open.value = false
}
</script>

<template>
  <slot name="activator" :props="activator" />
  <div
    v-if="rendered"
    :id="popover.id"
    ref="content"
    popover
    class="menu"
    :style="style"
    @click="onContentClick"
  >
    <slot />
  </div>
</template>

<style>
@layer components {
  /* Shown only while open: an author `display` would beat the browser's hiding of a closed popover. */
  .menu:popover-open {
    display: flex;
  }
  .menu {
    flex-direction: column;
    min-width: anchor-size(width);
    max-height: calc(100% - 12px);
    padding: 0;
    overflow: visible;
    border: 0;
    border-radius: 4px;
    background: none;
    color: inherit;
    opacity: 1;
    transform: none;
    transform-origin: top;
    transition:
      opacity 0.2s cubic-bezier(0.4, 0, 0.2, 1),
      transform 0.2s cubic-bezier(0.4, 0, 0.2, 1),
      overlay 0.2s allow-discrete,
      display 0.2s allow-discrete;
  }
  .menu:not(:popover-open) {
    opacity: 0;
  }
  @starting-style {
    .menu:popover-open {
      opacity: 0;
      transform: scale(0.95);
    }
  }
  .menu > :is(.list, .card) {
    height: 100%;
    overflow: auto;
    border-radius: inherit;
    background: rgb(var(--v-theme-surface));
    box-shadow:
      0 1px 3px 0 rgba(var(--v-shadow-color), 0.3),
      0 4px 8px 3px rgba(var(--v-shadow-color), 0.15);
  }
  @media (prefers-reduced-motion: reduce) {
    .menu {
      transition: none;
    }
  }
}
</style>
