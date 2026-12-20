<script setup lang="ts">
// Vuetify's VProgressLinear: a bar filled to `model-value` percent, or two bars sliding through while `indeterminate`.
const props = withDefaults(defineProps<{
  modelValue?: number
  indeterminate?: boolean
  color?: string
  height?: number | string
  rounded?: boolean
  absolute?: boolean
}>(), { modelValue: 0, height: 4 })
const value = computed(() => Math.min(Math.max(props.modelValue, 0), 100))
const style = computed(() => ({ ...colorVars(props.color), height: unit(props.height) }))
</script>

<template>
  <div
    class="progress-linear" :class="{ 'progress-linear--colored': color, 'progress-linear--rounded': rounded, 'progress-linear--absolute': absolute }"
    :style role="progressbar" aria-valuemin="0" aria-valuemax="100" :aria-valuenow="indeterminate ? undefined : value"
  >
    <div class="progress-linear__background" />
    <template v-if="indeterminate">
      <div class="progress-linear__bar progress-linear__bar--long" />
      <div class="progress-linear__bar progress-linear__bar--short" />
    </template>
    <div v-else class="progress-linear__bar" :style="{ width: `${value}%` }" />
  </div>
</template>

<style>
@layer components {
  .progress-linear {
    position: relative;
    width: 100%;
    overflow: hidden;
    transition: 0.2s cubic-bezier(0.4, 0, 0.2, 1);
  }
  .progress-linear--colored {
    color: rgb(var(--c));
  }
  .progress-linear--rounded {
    border-radius: 9999px;
  }
  .progress-linear--absolute {
    position: absolute;
    top: 0;
    left: 0;
    z-index: 1;
  }
  .progress-linear__background,
  .progress-linear__bar {
    position: absolute;
    top: 0;
    bottom: 0;
    left: 0;
    background: currentColor;
  }
  .progress-linear__background {
    width: 100%;
    opacity: 0.12;
  }
  .progress-linear__bar {
    transition: width 0.2s cubic-bezier(0.4, 0, 0.2, 1);
  }
  .progress-linear__bar--long {
    animation: progress-long 2.2s infinite;
  }
  .progress-linear__bar--short {
    animation: progress-short 2.2s infinite;
  }
  @keyframes progress-long {
    0%,
    60% {
      left: -90%;
      right: 107%;
    }
    100% {
      left: 107%;
      right: -35%;
    }
  }
  @keyframes progress-short {
    0% {
      left: -200%;
      right: 107%;
    }
    60%,
    100% {
      left: 107%;
      right: -8%;
    }
  }
  @media (forced-colors: active) {
    .progress-linear {
      border: thin solid buttontext;
    }
    .progress-linear__bar {
      background-color: highlight;
    }
  }
}
</style>
