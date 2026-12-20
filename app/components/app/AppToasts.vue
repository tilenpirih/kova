<script setup lang="ts">
import type { ToastKind } from '~/utils/toast'
import { mdiAlertOutline, mdiCheckCircleOutline, mdiCloseCircleOutline, mdiInformationOutline } from '@mdi/js'

const ICONS: Record<ToastKind, string> = { success: mdiCheckCircleOutline, info: mdiInformationOutline, warning: mdiAlertOutline, error: mdiCloseCircleOutline }
const GAP = 8

const shown = computed(() => toasts.value.toReversed())
const visibility = useDocumentVisibility()

// Open on hover, closed again half a second after the pointer leaves; timers start over once it does.
const hovered = ref(false)
let closing: ReturnType<typeof setTimeout> | undefined
function enter() {
  clearTimeout(closing)
  hovered.value = true
}
function leave() {
  closing = setTimeout(() => hovered.value = false, 500)
}
watch(() => toasts.value.length, count => {
  if (!count)
    hovered.value = false
})
const paused = computed(() => hovered.value || visibility.value === 'hidden')

// Each toast's size as it came in, newest on top: the others shrink behind it, or stack above it when open.
const sizes = reactive(new Map<number, { width: number, height: number }>())
function measure(id: number, el: unknown) {
  if (el instanceof HTMLElement && !sizes.has(id))
    sizes.set(id, { width: el.offsetWidth, height: el.offsetHeight })
}
function style(index: number) {
  if (!hovered.value) {
    const top = sizes.get(shown.value[0]!.id)
    return index && top
      ? { 'width': `${top.width - 2 * GAP * index}px`, 'height': `${top.height}px`, '--x': `${-GAP * index}px`, '--y': `${-GAP * index}px` }
      : {}
  }
  let y = 0
  for (const item of shown.value.slice(0, index))
    y += (sizes.get(item.id)?.height ?? 0) + GAP
  return { '--y': `${-y}px` }
}
function dismiss(id: number) {
  dismissToast(id)
  sizes.delete(id)
}

// The top layer, so a toast shows above an open dialog: shown again for each new one to stay above the latest.
// ponytail: a modal dialog makes everything outside it inert, so its toasts can't be hovered or dismissed; they
// still time out.
const box = ref<HTMLElement>()
onMounted(() => box.value?.showPopover())
watch(() => toasts.value.at(-1)?.id, () => {
  box.value?.hidePopover()
  box.value?.showPopover()
})
</script>

<template>
  <div ref="box" popover="manual" class="toasts" @mouseenter="enter" @mouseleave="leave">
    <transition-group name="toast">
      <div
        v-for="(item, i) in shown"
        :key="item.id"
        :ref="el => measure(item.id, el)"
        class="toast"
        :class="[`toast--${item.kind}`, { 'toast--collapsed': !hovered && i > 0 }]"
        :style="style(i)"
      >
        <app-icon class="toast__icon" :icon="ICONS[item.kind]" />
        <div class="toast__text" role="status" aria-live="polite">
          {{ item.text }}
        </div>
        <app-btn class="toast__close" variant="text" :text="t('Dismiss')" @click="dismiss(item.id)" />
        <div v-if="!paused" class="toast__timer" :style="{ animationDuration: `${item.timeout}ms` }" @animationend="dismiss(item.id)" />
      </div>
    </transition-group>
  </div>
</template>

<style>
@layer components {
  .toasts {
    position: fixed;
    inset: auto 0 calc(var(--layout-bottom, 0px) + env(safe-area-inset-bottom)) auto;
    width: 0;
    height: 0;
    margin: 0;
    padding: 0;
    border: 0;
    background: none;
    overflow: visible;
  }

  /* Material 3's container colours, the border and icon in the strong one, as TIM's toasts. */
  .toast {
    --x: 0px;
    --y: 0px;
    position: absolute;
    right: 8px;
    bottom: 8px;
    display: flex;
    align-items: center;
    min-width: min(344px, calc(100vw - 16px));
    max-width: min(672px, calc(100vw - 16px));
    min-height: 48px;
    width: max-content;
    overflow: hidden;
    border: 1px solid rgba(var(--toast), 0.6);
    border-radius: 4px;
    background: rgb(var(--v-theme-toast-bg));
    color: rgb(var(--v-theme-on-toast-bg));
    box-shadow:
      0 1px 2px 0 rgba(var(--v-shadow-color), 0.3),
      0 2px 6px 2px rgba(var(--v-shadow-color), 0.15);
    transform: translate(var(--x), var(--y));
    transition:
      transform 0.2s cubic-bezier(0.4, 0, 0.2, 1),
      width 0.35s cubic-bezier(0.4, 0, 0.2, 1),
      height 0.35s cubic-bezier(0.4, 0, 0.2, 1);
  }
  .toast--success {
    --toast: var(--v-theme-success);
    --v-theme-toast-bg: var(--v-theme-success-container);
    --v-theme-on-toast-bg: var(--v-theme-on-success-container);
  }
  .toast--info {
    --toast: var(--v-theme-info);
    --v-theme-toast-bg: var(--v-theme-info-container);
    --v-theme-on-toast-bg: var(--v-theme-on-info-container);
  }
  .toast--warning {
    --toast: var(--v-theme-warning);
    --v-theme-toast-bg: var(--v-theme-warning-container);
    --v-theme-on-toast-bg: var(--v-theme-on-warning-container);
  }
  .toast--error {
    --toast: var(--v-theme-error);
    --v-theme-toast-bg: var(--v-theme-error-container);
    --v-theme-on-toast-bg: var(--v-theme-on-error-container);
  }
  .toast--collapsed {
    min-width: 0;
  }
  .toast--collapsed > * {
    opacity: 0;
  }
  .toast__icon {
    flex: none;
    margin-inline: 16px 12px;
    color: rgb(var(--toast));
    font-size: 24px;
  }
  .toast__text {
    flex: 1 1;
    padding: 14px 16px 14px 0;
    font-size: 0.875rem;
    letter-spacing: 0.0178571429em;
    line-height: 1.4285714286;
  }
  .toast__close.btn {
    flex: none;
    margin-inline-end: 8px;
    padding: 0 8px;
    min-width: auto;
  }
  .toast__timer {
    position: absolute;
    inset: auto 0 0;
    height: 4px;
    background: rgb(var(--toast));
    transform-origin: left;
    animation: toast-timer linear forwards;
  }
  @keyframes toast-timer {
    to {
      transform: scaleX(0);
    }
  }

  .toast-enter-active,
  .toast-leave-active {
    transition-duration: 0.15s;
    transition-timing-function: cubic-bezier(0, 0, 0.2, 1);
  }
  .toast-enter-active {
    transition-property: opacity, scale;
  }
  .toast-enter-from {
    opacity: 0;
    scale: 0.8;
  }
  .toast-leave-active {
    transition-property: opacity;
  }
  .toast-leave-to {
    opacity: 0;
  }
  @media (prefers-reduced-motion: reduce) {
    .toast-enter-active {
      transition-property: opacity;
    }
  }
}
</style>
