<script setup lang="ts">
import type { RouteLocationRaw } from 'vue-router'
import { TabsItem } from '@vuetify/v0'
import { TABS_COLOR } from '~/utils/ui'

// Vuetify's VTab: a text button (a link with `to`) in <app-tabs>, the slider under its words while picked, in the tabs'
// colour (else `base-color`). A link tab keeps Enter for the browser: vuetify0's manual activation would swallow it.
defineProps<{ value: unknown, text?: string, prependIcon?: string, to?: RouteLocationRaw, baseColor?: string }>()
const color = inject(TABS_COLOR, () => undefined)
const btn = useTemplateRef<{ $el: HTMLElement }>('btn')

function keydown(attrs: { onKeydown: (e: KeyboardEvent) => void }, link: boolean) {
  return (e: KeyboardEvent) => link && e.key === 'Enter' ? undefined : attrs.onKeydown(e)
}
</script>

<template>
  <tabs-item v-slot="{ attrs, isSelected }" :value :el="() => btn?.$el" :as="to ? 'a' : 'button'" renderless>
    <app-btn
      ref="btn" v-bind="{ ...attrs, 'aria-controls': undefined, 'onKeydown': keydown(attrs, !!to) }" :to :prepend-icon
      variant="text" :active="false" :color="isSelected ? color() : baseColor" class="tab"
    >
      <slot>{{ text }}</slot>
      <span class="tab__slider" />
    </app-btn>
  </tabs-item>
</template>
