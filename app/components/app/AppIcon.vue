<script setup lang="ts">
// An @mdi/js icon as an inline SVG in the text's colour, sized like Vuetify's VIcon: a named size is relative to the
// text around it (default 1.5em), a number is pixels.
const props = withDefaults(defineProps<{
  icon: string
  size?: 'x-small' | 'small' | 'default' | 'large' | 'x-large' | number | string
  /** A theme colour. */
  color?: string
  start?: boolean
  end?: boolean
}>(), { size: 'default' })
const attrs = useAttrs()

const NAMED = new Set(['x-small', 'small', 'default', 'large', 'x-large'])
const style = computed(() => ({
  fontSize: NAMED.has(String(props.size)) ? undefined : /^\d+$/.test(String(props.size)) ? `${props.size}px` : props.size,
  color: props.color && `rgb(var(--v-theme-${props.color}))`,
}))
// Named (aria-label), it's a picture someone reads; otherwise decoration beside the text.
const named = computed(() => !!attrs['aria-label'])
</script>

<template>
  <svg
    class="icon" :class="{ [`icon--${size}`]: NAMED.has(String(size)), 'icon--start': start, 'icon--end': end }" :style="style"
    viewBox="0 0 24 24" :role="named ? 'img' : undefined" :aria-hidden="named ? undefined : 'true'"
  ><path :d="icon" /></svg>
</template>

<style>
@layer components {
  .icon {
    --icon-multiplier: 1;
    display: inline-block;
    flex-shrink: 0;
    width: 1em;
    min-width: 1em;
    height: 1em;
    fill: currentColor;
    vertical-align: middle;
    user-select: none;
  }
  .icon--x-small {
    font-size: calc(var(--icon-multiplier) * 1em);
  }
  .icon--small {
    font-size: calc(var(--icon-multiplier) * 1.25em);
  }
  .icon--default {
    font-size: calc(var(--icon-multiplier) * 1.5em);
  }
  .icon--large {
    font-size: calc(var(--icon-multiplier) * 1.75em);
  }
  .icon--x-large {
    font-size: calc(var(--icon-multiplier) * 2em);
  }
  .icon--start {
    margin-inline-end: 8px;
  }
  .icon--end {
    margin-inline-start: 8px;
  }
}
</style>
