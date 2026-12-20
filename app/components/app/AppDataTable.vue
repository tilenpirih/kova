<script setup lang="ts" generic="T extends Record<string, any>">
import type { DataTableContext } from '@vuetify/v0'
import type { Density } from '~/utils/ui'
import { mdiArrowDown, mdiArrowUp, mdiMinusBox } from '@mdi/js'
import { createDataTable } from '@vuetify/v0'

// Vuetify's VDataTable as this app uses it, over vuetify0's createDataTable (search, sort, pages, selection): the
// header sorts a column on click, an #item.<key> slot renders a cell, the footer picks how many rows a page shows.
export interface DataTableHeader { title: string, key: string, sortable?: boolean, align?: 'start' | 'end' }
const props = withDefaults(defineProps<{
  headers: DataTableHeader[]
  items: readonly T[]
  itemValue?: string
  sortBy?: { key: string, order: 'asc' | 'desc' }[]
  density?: Density
  itemsPerPage?: number
  hover?: boolean
  showSelect?: boolean
  selectStrategy?: 'page' | 'all'
  search?: string | null
  noDataText?: string
}>(), { density: 'default', itemsPerPage: 10, selectStrategy: 'page' })
defineSlots<Record<`item.${string}`, (props: { item: T }) => unknown>>()
const selected = defineModel<unknown[]>({ default: () => [] })

const perPage = ref(props.itemsPerPage)
const table: DataTableContext<T> = createDataTable<T>({
  selectStrategy: props.selectStrategy,
  locale: useI18n().locale.value,
  pagination: { itemsPerPage: () => perPage.value === -1 ? Math.max(table.total.value, 1) : perPage.value },
})
table.columns.onboard(props.headers.map(h => ({ id: h.key, title: h.title, sortable: h.sortable !== false, filterable: true })))
for (const { key, order } of props.sortBy ?? []) {
  table.sort.toggle(key)
  if (order === 'desc')
    table.sort.toggle(key)
}
watch(() => props.items, items => {
  table.clear()
  table.onboard(items.map((value, i) => ({ id: props.itemValue ? value[props.itemValue] : i, value })))
}, { immediate: true })
watch(() => props.search, q => table.search(q ?? ''), { immediate: true })

// The model and vuetify0's selection, each following the other.
const { selection } = table
const same = (ids: unknown[]) => ids.length === selection.selectedIds.size && ids.every(id => selection.isSelected(id as never))
watch(selected, ids => {
  if (same(ids))
    return
  selection.unselectAll()
  for (const id of ids) selection.select(id as never)
}, { immediate: true })
watch(() => [...selection.selectedIds], ids => same(selected.value) || (selected.value = ids))

const idOf = (item: T) => props.itemValue ? item[props.itemValue] : props.items.indexOf(item)
const PER_PAGE = () => [10, 25, 50, 100].map(n => ({ title: String(n), value: n })).concat({ title: t('All'), value: -1 })
const ariaSort = (key: string) => ({ asc: 'ascending', desc: 'descending', none: undefined } as const)[table.sort.direction(key)]
const p = table.pagination
</script>

<template>
  <app-table class="data-table" :density :hover>
    <thead>
      <tr>
        <th v-if="showSelect" class="data-table__select">
          <app-checkbox
            :model-value="selection.isAllSelected.value || selection.isMixed.value" :true-icon="selection.isMixed.value ? mdiMinusBox : undefined"
            :aria-label="t('Select all')" @update:model-value="selection.toggleAll()"
          />
        </th>
        <th
          v-for="h in headers" :key="h.key" :class="[`data-table__th--${h.align ?? 'start'}`, { 'data-table__th--sortable': h.sortable !== false, 'data-table__th--sorted': table.sort.direction(h.key) !== 'none' }]"
          :aria-sort="ariaSort(h.key)" :tabindex="h.sortable !== false ? 0 : undefined"
          @click="h.sortable !== false && table.sort.toggle(h.key)" @keydown.enter="h.sortable !== false && table.sort.toggle(h.key)"
        >
          <div class="data-table__header">
            <span>{{ h.title }}</span>
            <app-icon v-if="h.sortable !== false" :icon="table.sort.direction(h.key) === 'desc' ? mdiArrowDown : mdiArrowUp" class="data-table__sort-icon" />
          </div>
        </th>
      </tr>
    </thead>
    <tbody>
      <tr v-for="item in table.items.value" :key="String(idOf(item))">
        <td v-if="showSelect" class="data-table__select">
          <app-checkbox
            :model-value="selection.isSelected(idOf(item))" :aria-label="t('Select row')"
            @update:model-value="selection.toggle(idOf(item))"
          />
        </td>
        <td v-for="h in headers" :key="h.key" :class="`data-table__td--${h.align ?? 'start'}`">
          <slot :name="`item.${h.key}`" :item>
            {{ item[h.key] }}
          </slot>
        </td>
      </tr>
      <tr v-if="!table.items.value.length" class="data-table__no-data">
        <td :colspan="headers.length + (showSelect ? 1 : 0)">
          {{ noDataText ?? t('No data available') }}
        </td>
      </tr>
    </tbody>
    <template #bottom>
      <div class="data-table__footer">
        <div class="data-table__per-page">
          <span>{{ t('Items per page:') }}</span>
          <app-select v-model="perPage" :items="PER_PAGE()" density="compact" hide-details :aria-label="t('Items per page:')" />
        </div>
        <div class="data-table__info">
          {{ t('{start}-{stop} of {total}', { start: table.total.value ? p.pageStart.value + 1 : 0, stop: p.pageStop.value, total: table.total.value }) }}
        </div>
        <app-pagination
          v-model="p.page.value" :length="p.pages" :total-visible="0" density="comfortable" variant="plain" rounded show-first-last-page
          class="data-table__pagination"
        />
      </div>
    </template>
  </app-table>
</template>

<style>
@layer components {
  .data-table {
    width: 100%;
  }
  .data-table :is(.data-table__th--end, .data-table__td--end) {
    text-align: end;
  }
  .data-table__th--end .data-table__header {
    flex-direction: row-reverse;
  }
  .data-table__header {
    display: flex;
    align-items: center;
  }
  .data-table__th--sortable {
    cursor: pointer;
  }
  .data-table__sort-icon {
    opacity: 0;
  }
  .data-table__th--sorted .data-table__sort-icon {
    opacity: 1;
  }
  .data-table__th--sortable:not(.data-table__th--sorted):is(:hover, :focus-visible) .data-table__sort-icon {
    opacity: 0.5;
  }
  .table__wrapper > table > * > tr > .data-table__select {
    width: 1px;
    padding: 0 8px;
  }
  .data-table__select .checkbox .selection-control {
    min-height: 0;
  }
  .data-table__no-data {
    text-align: center;
  }
  .data-table__footer {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: flex-end;
    padding: 8px 4px;
  }
  .data-table__per-page {
    display: flex;
    align-items: center;
    justify-content: center;
  }
  .data-table__per-page > span {
    padding-inline-end: 8px;
  }
  .data-table__per-page > .field {
    width: 90px;
  }
  .data-table__info {
    display: flex;
    justify-content: flex-end;
    min-width: 116px;
    padding: 0 16px;
  }
}
</style>
