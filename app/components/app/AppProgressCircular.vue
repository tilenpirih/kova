<script setup lang="ts">
// Vuetify's VProgressCircular, indeterminate: a spinning arc over a faint ring. `size` and `width` in pixels.
const props = withDefaults(defineProps<{ size?: number | string, width?: number | string, color?: string, indeterminate?: boolean }>(), { size: 32, width: 4 })
// Vuetify's geometry: a circle of radius 20 in a viewBox that leaves room for the stroke.
const diameter = computed(() => 20 / (1 - Number(props.width) / Number(props.size)) * 2)
const stroke = computed(() => Number(props.width) / Number(props.size) * diameter.value)
</script>

<template>
  <div class="progress-circular" role="progressbar" :style="{ width: `${size}px`, height: `${size}px`, color: color && `rgb(var(--v-theme-${color}))` }">
    <svg :viewBox="`0 0 ${diameter} ${diameter}`">
      <circle class="progress-circular__underlay" fill="transparent" cx="50%" cy="50%" r="20" :stroke-width="stroke" />
      <circle class="progress-circular__overlay" fill="transparent" cx="50%" cy="50%" r="20" :stroke-width="stroke" />
    </svg>
  </div>
</template>

<style>
@layer components {
  .progress-circular {
    position: relative;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    overflow: hidden;
    vertical-align: middle;
  }
  .progress-circular > svg {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    margin: auto;
    animation: progress-circular-rotate 1.4s linear infinite;
    transform-origin: center center;
  }
  .progress-circular__underlay {
    stroke: rgba(var(--v-border-color), 0.12);
  }
  .progress-circular__overlay {
    stroke: currentColor;
    stroke-dasharray: 25, 200;
    stroke-dashoffset: 0;
    stroke-linecap: round;
    transform-origin: center center;
    transform: rotate(-90deg);
    animation:
      progress-circular-dash 1.4s ease-in-out infinite,
      progress-circular-rotate 1.4s linear infinite;
  }
  @keyframes progress-circular-dash {
    0% {
      stroke-dasharray: 1, 200;
      stroke-dashoffset: 0;
    }
    50% {
      stroke-dasharray: 100, 200;
      stroke-dashoffset: -15px;
    }
    100% {
      stroke-dasharray: 100, 200;
      stroke-dashoffset: -124px;
    }
  }
  @keyframes progress-circular-rotate {
    100% {
      transform: rotate(270deg);
    }
  }
}
</style>
