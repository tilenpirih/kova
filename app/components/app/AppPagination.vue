<script setup lang="ts">
import type { Density } from '~/utils/ui'
import { mdiChevronLeft, mdiChevronRight, mdiPageFirst, mdiPageLast } from '@mdi/js'
import { createPagination } from '@vuetify/v0'

// Vuetify's VPagination: previous, the pages (vuetify0's createPagination picks which, with ellipses), next; first and
// last with `show-first-last-page`. Vuetify counted `total-visible` without the ellipses, hence the + 1.
const props = withDefaults(defineProps<{
  length: number
  totalVisible?: number
  density?: Density
  variant?: 'text' | 'plain'
  rounded?: boolean
  showFirstLastPage?: boolean
}>(), { totalVisible: 7, density: 'default', variant: 'text' })
const model = defineModel<number>({ default: 1 })
const pagination = createPagination({
  page: model,
  size: () => props.length,
  itemsPerPage: 1,
  visible: () => props.totalVisible && props.totalVisible + 1,
  ellipsis: '…',
})
const btn = computed(() => ({ density: props.density, variant: props.variant, icon: true }))
</script>

<template>
  <nav class="pagination" :class="{ 'pagination--rounded': rounded }" :aria-label="t('Pagination')">
    <ul class="pagination__list">
      <li v-if="showFirstLastPage">
        <app-btn v-bind="btn" :icon="mdiPageFirst" :disabled="pagination.isFirst.value" :aria-label="t('First page')" @click="pagination.first()" />
      </li>
      <li class="pagination__prev">
        <app-btn v-bind="btn" :icon="mdiChevronLeft" :disabled="pagination.isFirst.value" :aria-label="t('Previous page')" @click="pagination.prev()" />
      </li>
      <li v-for="(item, i) in pagination.items.value" :key="item.type === 'page' ? item.value : `e${i}`">
        <app-btn v-if="item.type === 'ellipsis'" v-bind="btn" disabled>
          {{ item.value }}
        </app-btn>
        <app-btn
          v-else v-bind="btn" :active="item.value === model" :aria-current="item.value === model"
          :aria-label="item.value === model ? t('Page {page}, current page', { page: item.value }) : t('Go to page {page}', { page: item.value })"
          @click="model = item.value"
        >
          {{ item.value }}
        </app-btn>
      </li>
      <li class="pagination__next">
        <app-btn v-bind="btn" :icon="mdiChevronRight" :disabled="pagination.isLast.value" :aria-label="t('Next page')" @click="pagination.next()" />
      </li>
      <li v-if="showFirstLastPage">
        <app-btn v-bind="btn" :icon="mdiPageLast" :disabled="pagination.isLast.value" :aria-label="t('Last page')" @click="pagination.last()" />
      </li>
    </ul>
  </nav>
</template>

<style>
@layer components {
  .pagination {
    min-width: 0;
  }
  .pagination__list {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 100%;
    margin: 0;
    padding: 0;
    list-style-type: none;
  }
  .pagination__list > li {
    margin: 0.3rem;
  }
  .pagination .btn {
    width: auto;
    min-width: calc(var(--btn-height) + 12px + var(--btn-icon-density, 0px));
    padding-inline: 5px;
    border-radius: 4px;
  }
  .pagination--rounded .btn {
    border-radius: 50%;
  }
  :is(.pagination__prev, .pagination__next) .btn {
    width: calc(var(--btn-height) + 12px + var(--btn-icon-density, 0px));
    padding-inline: 0;
  }
}
</style>
