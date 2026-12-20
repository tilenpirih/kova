<script setup lang="ts">
import type { Density } from '~/utils/ui'
import { TabsList, TabsRoot } from '@vuetify/v0'
import { TABS_COLOR } from '~/utils/ui'

// Vuetify's VTabs (slider-variant primary): vuetify0's Tabs for the selection, roving focus and ARIA, the arrows only
// moving focus as Vuetify's do (Enter picks). A row that scrolls sideways when it has no room, the picked tab in view.
// `mandatory`, not vuetify0's 'force': that picks the first tab as it registers, before the one the model names exists,
// and on the server that write is a redirect when the model is the URL (admin's ?tab=).
// ponytail: no overflow arrows (Vuetify shows them on a wide screen that overflows); add them if a desktop row ever does.
defineOptions({ inheritAttrs: false })
const props = withDefaults(defineProps<{ density?: Density, color?: string }>(), { density: 'default' })
const model = defineModel<any>()
provide(TABS_COLOR, () => props.color)

const list = useTemplateRef<{ $el: HTMLElement }>('list')
// Vuetify's slide group: only a tab that is cut off moves into view, with 40 % of its width to spare.
function reveal() {
  const el = list.value?.$el
  const tab = el?.querySelector<HTMLElement>('[aria-selected="true"]')
  if (!el || !tab)
    return
  const spare = tab.offsetWidth * 0.4
  if (el.scrollLeft > tab.offsetLeft)
    el.scrollLeft = tab.offsetLeft - spare
  else if (el.scrollLeft + el.clientWidth < tab.offsetLeft + tab.offsetWidth)
    el.scrollLeft = tab.offsetLeft + tab.offsetWidth - el.clientWidth + spare
}
onMounted(reveal)
watch(model, () => nextTick(reveal))
</script>

<template>
  <tabs-root v-model="model" activation="manual" mandatory>
    <tabs-list ref="list" v-bind="$attrs" class="tabs" :class="`tabs--density-${density}`">
      <slot />
    </tabs-list>
  </tabs-root>
</template>

<style>
@layer components {
  .tabs {
    /* The tabs' offsetLeft, which reveal() reads, counts from here. */
    position: relative;
    display: flex;
    flex: 1 1 auto;
    height: var(--tabs-height);
    overflow-x: auto;
    scrollbar-width: none;
  }
  .tabs--density-default {
    --tabs-height: 48px;
  }
  .tabs--density-comfortable {
    --tabs-height: 44px;
  }
  .tabs--density-compact {
    --tabs-height: 36px;
  }
  .tabs > .tab {
    height: var(--tabs-height);
    min-width: 90px;
    max-width: 360px;
    border-radius: 0;
  }
  .tab > .btn__content {
    position: relative;
    align-self: stretch;
  }
  .tab__slider {
    position: absolute;
    bottom: 0;
    inset-inline-start: 0;
    width: 100%;
    height: 3px;
    border-start-start-radius: 3px;
    border-start-end-radius: 3px;
    background: currentColor;
    opacity: 0;
    pointer-events: none;
  }
  .tab[aria-selected='true'] .tab__slider {
    opacity: 1;
  }
  @media (forced-colors: active) {
    .tab[aria-selected='true'] {
      color: highlight;
    }
    .tab__slider {
      background: highlight;
    }
  }
}
</style>
