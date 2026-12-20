<script setup lang="ts">
// Vuetify's VEmptyState as this app set it: a 48 px icon, a headline the size of a page title, its text, the actions.
defineProps<{ icon?: string, headline?: string, title?: string, text?: string }>()
</script>

<template>
  <div class="empty-state">
    <div v-if="icon" class="empty-state__media">
      <app-icon :icon :size="48" />
    </div>
    <div v-if="headline" class="empty-state__headline">
      {{ headline }}
    </div>
    <div v-if="title" class="empty-state__title">
      {{ title }}
    </div>
    <div v-if="text" class="empty-state__text">
      {{ text }}
    </div>
    <div v-if="$slots.default" class="empty-state__content">
      <slot />
    </div>
    <div v-if="$slots.actions" class="empty-state__actions">
      <slot name="actions" />
    </div>
  </div>
</template>

<style>
@layer components {
  .empty-state {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    min-height: 100%;
    padding: 16px;
  }
  .empty-state__media {
    width: 100%;
    text-align: center;
  }
  .empty-state__media .icon,
  .empty-state__headline {
    color: color-mix(
      in srgb,
      rgb(var(--v-theme-on-surface)) calc(var(--v-medium-emphasis-opacity) * 100%),
      transparent
    );
  }
  .empty-state__headline {
    margin-bottom: 8px;
    font-size: 1.5rem;
    line-height: 2rem;
    text-align: center;
  }
  .empty-state__title {
    margin-bottom: 4px;
    font-size: 1.375rem;
    line-height: 1.2727272727;
    text-align: center;
  }
  .empty-state__text {
    max-width: 500px;
    padding: 0 16px;
    font-size: 0.875rem;
    line-height: 1.4285714286;
    text-align: center;
  }
  .empty-state__content {
    padding: 24px 0;
  }
  .empty-state__actions {
    display: flex;
    gap: 8px;
    padding: 16px;
  }
  /* Vuetify gave the actions' buttons an "initial" colour unless they had their own. */
  /* Vuetify gives its action buttons the colour surface-variant. */
  .empty-state__actions .btn:not(.btn--colored):is(.btn--text, .btn--tonal, .btn--outlined, .btn--plain) {
    color: rgb(var(--v-theme-surface-variant));
  }
  .empty-state__actions .btn:not(.btn--colored):is(.btn--elevated, .btn--flat) {
    background: rgb(var(--v-theme-surface-variant));
    color: rgb(var(--v-theme-on-surface-variant));
  }
}
</style>
