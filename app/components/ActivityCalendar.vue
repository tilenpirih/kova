<script setup lang="ts">
// What someone did in the last year, a square a day, darker the more it was: the top of their page. A week a column,
// Monday first, in the viewer's zone.
const props = defineProps<{ user: string }>()

const dates = useDates()
const dayjs = useDayjs()
const { locale } = useI18n()
const { data } = await useFetch<Record<string, number>>('/api/activity/days', { query: computed(() => ({ user: props.user, zone: dates.timezone })), default: () => ({}) })

const WEEKS = 53
const cells = computed(() => {
  const today = dayjs.utc(dates.day())
  const monday = today.subtract((today.day() + 6) % 7, 'day').subtract(WEEKS - 1, 'week')
  return Array.from({ length: today.diff(monday, 'day') + 1 }, (_, i) => {
    const day = monday.add(i, 'day')
    const key = day.format('YYYY-MM-DD')
    return { column: Math.floor(i / 7), row: i % 7, value: data.value[key] ?? 0, day }
  })
})
const total = computed(() => cells.value.reduce((n, c) => n + c.value, 0))
// A month's name over the first week that starts in it; not on one cut short by the next.
const months = computed(() => {
  const mondays = cells.value.filter(c => c.row === 0)
  return mondays.map((c, i) => i < mondays.length - 2 && c.day.month() !== mondays[i - 1]?.day.month() && c.day.month() === mondays[i + 2]?.day.month() ? c.day.locale(locale.value).format('MMM') : '')
})
const weekday = (row: number) => row % 2 ? '' : cells.value[row]!.day.locale(locale.value).format('dd')
const step = (percent: number) => `color-mix(in oklab, rgb(var(--v-theme-primary)) ${percent}%, rgb(var(--v-theme-surface-container-high)))`
const STEPS = [{ min: 0, color: step(0) }, { min: 1, color: step(38) }, { min: 4, color: step(60) }, { min: 8, color: step(80) }, { min: 15, color: step(100) }]
</script>

<template>
  <section v-if="total" class="flex flex-col gap-2">
    <h2 class="text-label-large text-medium-emphasis">
      {{ t('{count} contribution in the last year | {count} contributions in the last year', total) }}
    </h2>
    <!-- Reversed, so a narrow screen starts at today and scrolls back. -->
    <div class="flex flex-row-reverse overflow-x-auto pb-1">
      <v-heatmap
        class="flex-none mr-auto" :items="cells" :columns="months.map((_, i) => i)" :rows="[0, 1, 2, 3, 4, 5, 6]" :cell-size="16" :gap="4" rounded="4" :thresholds="STEPS"
        :item-props="c => ({ title: `${dates.formatDay(c.raw.day)}: ${c.value}` })"
      >
        <template #column-header="{ column }">
          <span class="whitespace-nowrap">{{ months[column] }}</span>
        </template>
        <template #row-header="{ row }">
          {{ weekday(row) }}
        </template>
      </v-heatmap>
    </div>
  </section>
</template>
