<script setup lang="ts">
const { modelValue = true, color } = defineProps<{ modelValue?: boolean, content?: string | number, dot?: boolean, inline?: boolean, color?: string }>()

const badgeStyle = computed(() => color ? { background: `rgb(var(--v-theme-${color}))`, color: `rgb(var(--v-theme-on-${color}, var(--v-theme-on-surface)))` } : undefined)
</script>

<template>
  <!-- On the top end corner of what it wraps, or a dot of its own in the line (inline). -->
  <span class="badge" :class="{ 'badge--dot': dot, 'badge--inline': inline }">
    <span class="badge__wrapper">
      <slot />
      <span v-if="modelValue" class="badge__badge" :style="badgeStyle" :aria-hidden="dot || undefined">{{ dot ? '' : content }}</span>
    </span>
  </span>
</template>

<style>
@layer components {
  .badge {
    display: inline-block;
    line-height: 1;
  }
  .badge__wrapper {
    position: relative;
    display: flex;
  }
  .badge__badge {
    position: absolute;
    bottom: calc(100% - 12px);
    left: calc(100% - 12px);
    display: inline-flex;
    align-items: center;
    justify-content: center;
    min-width: 20px;
    height: 1.25rem;
    padding: 4px 6px;
    border-radius: 10px;
    background: rgb(var(--v-theme-surface-variant));
    color: rgb(var(--v-theme-on-surface-variant));
    font-family: var(--v-font-body);
    font-size: 0.75rem;
    font-weight: 500;
    white-space: nowrap;
  }
  .badge--dot .badge__badge {
    bottom: calc(100% - 8px);
    left: calc(100% - 8px);
    width: 9px;
    height: 9px;
    min-width: 0;
    padding: 0;
    border-radius: 50%;
  }
  .badge--inline .badge__wrapper {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    margin: 0 4px;
  }
  .badge--inline .badge__badge {
    position: relative;
    inset: auto;
  }
  @media (forced-colors: active) {
    .badge__badge {
      forced-color-adjust: preserve-parent-color;
      background: canvastext !important;
      color: canvas !important;
    }
  }
}
</style>
