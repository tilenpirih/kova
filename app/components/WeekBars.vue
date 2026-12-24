<script setup lang="ts">
// Commits a week as columns, the last one this week; the one under the pointer says which week and how many.
const props = defineProps<{ weeks: number[], start: string }>()

const dates = useDates()
const dayjs = useDayjs()
const { locale } = useI18n()
const day = (week: number) => dayjs.utc(props.start).add(week, 'week')
// The axis ends at a round number: 1, 2 or 5 and noughts.
const top = computed(() => {
  const max = Math.max(1, ...props.weeks)
  const unit = 10 ** Math.floor(Math.log10(max))
  return [1, 2, 5, 10].map(n => n * unit).find(n => n >= max)!
})
const months = computed(() => props.weeks.map((_, w) => w && day(w).month() !== day(w - 1).month() ? day(w).locale(locale.value).format('MMM') : ''))
const at = ref<{ week: number, target: Element }>()
const tip = computed(() => at.value && t('Week of {date}: {count} commit | Week of {date}: {count} commits', { date: dates.formatDay(day(at.value.week)), count: props.weeks[at.value.week]! }, props.weeks[at.value.week]!))
function over(e: Event) {
  const target = (e.target as Element).closest<HTMLElement>('[data-week]')
  at.value = target ? { week: Number(target.dataset.week), target } : undefined
}
</script>

<template>
  <div class="grid grid-cols-[auto_1fr] gap-x-2 text-body-small text-medium-emphasis">
    <div class="flex flex-col justify-between items-end h-36 -my-2">
      <span v-for="n in top % 2 ? [top, 0] : [top, top / 2, 0]" :key="n">{{ n.toLocaleString(locale) }}</span>
    </div>
    <div class="relative flex items-stretch h-32 hairline-b" role="img" :aria-label="t('Commits a week over the last year, {count} at most', { count: Math.max(...weeks) })" @pointerover="over" @pointerleave="at = undefined">
      <div class="absolute inset-x-0 top-0 gridline" />
      <div v-if="top % 2 === 0" class="absolute inset-x-0 top-1/2 gridline" />
      <div v-for="(n, w) in weeks" :key="w" :data-week="w" class="week relative flex-1 min-w-0 flex items-end justify-center px-px">
        <div v-if="n" class="w-full max-w-6 rounded-t bg-primary min-h-[2px]" :style="{ height: `${n / top * 100}%` }" />
      </div>
    </div>
    <span />
    <div class="flex h-5" aria-hidden="true">
      <span v-for="(m, w) in months" :key="w" class="flex-1 min-w-0 whitespace-nowrap" :class="{ 'max-sm:invisible': day(w).month() % 2 }">{{ m }}</span>
    </div>
    <v-tooltip v-if="at" :model-value="true" :target="at.target" location="top" :text="tip" :open-delay="0" />
  </div>
</template>

<style scoped>
.gridline {
  border-top: 1px solid rgba(var(--v-border-color), calc(var(--v-border-opacity) * 0.7));
}
.week:hover {
  background: rgba(var(--v-theme-on-surface), var(--v-hover-opacity));
}
</style>
