<script setup lang="ts">
// Vuetify's VCardItem: a card's icon, title and subtitle, and the append slot at the end.
defineProps<{ title?: string | number, subtitle?: string | number, prependIcon?: string }>()
</script>

<template>
  <div class="card-item">
    <div v-if="prependIcon" class="card-item__prepend">
      <app-icon :icon="prependIcon" />
    </div>
    <div class="card-item__content">
      <div v-if="title || $slots.title" class="card-title">
        <slot name="title">
          {{ title }}
        </slot>
      </div>
      <div v-if="subtitle || $slots.subtitle" class="card-subtitle">
        <slot name="subtitle">
          {{ subtitle }}
        </slot>
      </div>
      <slot />
    </div>
    <div v-if="$slots.append" class="card-item__append">
      <slot name="append" />
    </div>
  </div>
</template>
