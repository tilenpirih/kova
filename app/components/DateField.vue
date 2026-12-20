<script setup lang="ts">
import { mdiCalendar, mdiChevronLeft, mdiChevronRight } from '@mdi/js'
import { createCalendar, usePopover } from '@vuetify/v0'

// From TIM: v-model as 'YYYY-MM-DD' (a calendar day, no time zone), shown and typed in the user's date format
// (Settings → Profile). Vuetify's VDateInput: a month's calendar under it while focused (vuetify0's createCalendar,
// which works in the same 'YYYY-MM-DD'); what is typed counts on Enter or on leaving the field.
defineOptions({ inheritAttrs: false })
const model = defineModel<string | null>()
const dates = useDates()
const { locale } = useI18n()

const text = ref('')
watch([model, () => dates.dateFormat], () => text.value = model.value ? dates.formatDay(model.value) : '', { immediate: true })
function commit() {
  if (!text.value?.trim())
    model.value = null
  else
    model.value = parseDay(text.value, dates.dateFormat) ?? model.value
  text.value = model.value ? dates.formatDay(model.value) : ''
}

const open = ref(false)
const popover = usePopover({ isOpen: open, positionArea: 'bottom span-right', positionTry: 'flip-block' })
const menu = ref<HTMLElement>()
popover.attach(() => menu.value)
// vuetify0's calendar has no null: an empty field is undefined to it.
const picked = computed({ get: () => model.value ?? undefined, set: v => model.value = v as string })
const calendar = createCalendar({ value: picked, locale, fixedWeeks: true })
watch(open, now => now && calendar.goto(model.value ?? dates.day()))
function pick(iso: string) {
  calendar.select(iso)
  open.value = false
}
// Focus stays in the input (the calendar's buttons take none), but for the month and year selects.
const field = useTemplateRef<{ input?: HTMLInputElement }>('field')
function leave(e: FocusEvent) {
  const to = e.relatedTarget as Node | null
  if (to && (menu.value?.contains(to) || to === field.value?.input))
    return
  open.value = false
  commit()
}

// Native selects for the month and the year, where Vuetify had a button for each.
const year = computed(() => Number(calendar.anchor.value.slice(0, 4)))
const month = computed(() => Number(calendar.anchor.value.slice(5, 7)))
const months = computed(() => {
  const format = new Intl.DateTimeFormat(locale.value, { month: 'short', timeZone: 'UTC' })
  return Array.from({ length: 12 }, (_, i) => format.format(Date.UTC(2026, i, 1)))
})
const years = computed(() => Array.from({ length: 101 }, (_, i) => year.value - 50 + i))
function go(y: number, m: number) {
  calendar.goto(`${y}-${String(m).padStart(2, '0')}`)
  field.value?.input?.focus()
}
</script>

<template>
  <app-text-field
    ref="field" v-model="text" v-bind="$attrs" :prepend-inner-icon="mdiCalendar" autocomplete="off"
    :field-attrs="{ style: popover.anchorStyles.value, onMousedown: () => (open = true) }"
    @focus="open = true" @focusout="leave" @keydown.enter="commit" @keydown.esc="open = false"
  >
    <div
      v-if="open || menu" :id="popover.id" ref="menu" popover="manual" class="date-picker" :style="popover.contentStyles.value"
      @mousedown="($event.target as HTMLElement).tagName === 'SELECT' || $event.preventDefault()" @focusout="leave"
    >
      <div class="date-picker__controls">
        <div class="date-picker__control">
          <app-btn :icon="mdiChevronLeft" variant="text" :aria-label="t('Previous month')" tabindex="-1" @click="calendar.prev()" />
          <span class="date-picker__select-box">
            <select :value="month" class="date-picker__select" :aria-label="t('Month')" @change="go(year, Number(($event.target as HTMLSelectElement).value))">
              <option v-for="(name, i) in months" :key="name" :value="i + 1">
                {{ name }}
              </option>
            </select>
          </span>
          <app-btn :icon="mdiChevronRight" variant="text" :aria-label="t('Next month')" tabindex="-1" @click="calendar.next()" />
        </div>
        <div class="date-picker__control">
          <app-btn :icon="mdiChevronLeft" variant="text" :aria-label="t('Previous year')" tabindex="-1" @click="calendar.step(-12)" />
          <span class="date-picker__select-box">
            <select :value="year" class="date-picker__select" :aria-label="t('Year')" @change="go(Number(($event.target as HTMLSelectElement).value), month)">
              <option v-for="y in years" :key="y" :value="y">
                {{ y }}
              </option>
            </select>
          </span>
          <app-btn :icon="mdiChevronRight" variant="text" :aria-label="t('Next year')" tabindex="-1" @click="calendar.step(12)" />
        </div>
      </div>
      <div class="date-picker__row date-picker__weekdays" aria-hidden="true">
        <span v-for="(day, i) in calendar.weekdays.value" :key="i">{{ day }}</span>
      </div>
      <div v-for="(week, w) in calendar.month.value.weeks" :key="w" class="date-picker__row">
        <app-btn
          v-for="cell in week" :key="cell.iso" :text="cell.day" tabindex="-1"
          :variant="cell.selected ? 'flat' : cell.today ? 'outlined' : 'text'" :color="cell.selected || cell.today ? 'primary' : undefined"
          class="date-picker__day" :class="{ 'date-picker__day--adjacent': cell.outside }" :aria-label="dates.formatDay(cell.iso)"
          :aria-pressed="cell.selected" @click="pick(cell.iso)"
        />
      </div>
    </div>
  </app-text-field>
</template>

<style>
@layer components {
  .date-picker {
    width: 328px;
    margin: 0;
    padding: 0 12px 8px;
    border: 0;
    border-radius: 4px;
    background: rgb(var(--v-theme-surface));
    color: color-mix(in srgb, rgb(var(--v-theme-on-surface)) calc(var(--v-high-emphasis-opacity) * 100%), transparent);
    box-shadow:
      0 1px 2px 0 rgba(var(--v-shadow-color), 0.3),
      0 2px 6px 2px rgba(var(--v-shadow-color), 0.15);
    font-size: 0.875rem;
    font-variant-numeric: tabular-nums;
  }
  .date-picker__controls {
    display: flex;
    align-items: center;
    justify-content: space-between;
    height: 56px;
    padding: 4px 0;
  }
  .date-picker__control {
    display: flex;
    align-items: center;
  }
  .date-picker__control .btn {
    --btn-height: 36px;
    width: 36px;
    height: 36px;
  }
  /* The select's arrow in the text's colour, as Vuetify's: a mask on the box around it (a select has no ::after). */
  .date-picker__select-box {
    position: relative;
    display: inline-flex;
  }
  .date-picker__select-box::after {
    content: '';
    position: absolute;
    top: 50%;
    right: 0;
    width: 20px;
    height: 20px;
    background: currentColor;
    pointer-events: none;
    translate: 0 -50%;
    mask: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24'%3E%3Cpath d='M7 10l5 5 5-5z'/%3E%3C/svg%3E")
      center / contain no-repeat;
  }
  .date-picker__select {
    padding: 0 20px 0 12px;
    border: 0;
    border-radius: 4px;
    background: transparent;
    color: inherit;
    font: inherit;
    cursor: pointer;
    appearance: none;
  }
  .date-picker__row {
    display: grid;
    grid-template-columns: repeat(7, 1fr);
    align-items: center;
    justify-items: center;
    height: 44px;
  }
  .date-picker .date-picker__day {
    --btn-size: 0.875rem;
    width: 36px;
    min-width: 0;
    height: 36px;
    padding: 0;
    border-radius: 50%;
  }
  .date-picker__day--adjacent {
    opacity: 0.5;
  }
}
</style>
