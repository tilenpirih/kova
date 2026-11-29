import type { ConfigType } from 'dayjs'
import { defineStore } from 'pinia'

// Dates and times as each person wants them (Settings → Preferences), as in DAS-PDR: everything is stored in UTC and
// shown in the user's time zone, else the browser's. The browser's zone is kept in a cookie so the server renders in
// it too and the page doesn't change on hydration (the very first visit renders UTC on both sides, then switches).

export const DATE_FORMATS = ['DD.MM.YYYY', 'YYYY-MM-DD', 'DD/MM/YYYY', 'MM/DD/YYYY'] as const
export const TIME_FORMATS = [
  { value: 'HH:mm', title: '24-hour (14:30)' },
  { value: 'hh:mm A', title: '12-hour (02:30 PM)' },
] as const

export const useDates = defineStore('dates', () => {
  const dayjs = useDayjs()
  const user = useUser()
  const browserTimezone = useCookie<string>('browser_timezone', { default: () => 'UTC', sameSite: 'lax', maxAge: 365 * 86_400 })

  const timezone = computed(() => user.value?.timezone || browserTimezone.value || 'UTC')
  const dateFormat = computed(() => user.value?.dateFormat || 'DD.MM.YYYY')
  const timeFormat = computed(() => user.value?.timeFormat || 'HH:mm')

  /** Called once the page has hydrated (plugins/dates.client.ts). */
  function updateBrowserTimezone() {
    const guessed = dayjs.tz.guess()
    if (guessed && guessed !== browserTimezone.value)
      browserTimezone.value = guessed
  }

  /** A UTC instant in the user's zone. */
  const local = (date?: ConfigType) => dayjs(date).tz(timezone.value)
  /** A wall-clock date and time typed in the user's zone (a date field, a time field), as a UTC ISO string. */
  const toUtc = (date: string, time = '00:00') => dayjs.tz(`${date}T${time}`, timezone.value).utc().format('YYYY-MM-DDTHH:mm:ss[Z]')

  return {
    timezone,
    dateFormat,
    timeFormat,
    updateBrowserTimezone,
    local,
    toUtc,
    /** "29.11.2026". */
    date: (d?: ConfigType) => local(d).format(dateFormat.value),
    /** A calendar day (a date picker's Date, no time zone) in the user's format. */
    formatDay: (d: unknown) => dayjs(d as ConfigType).format(dateFormat.value),
    /** "14:30". */
    time: (d?: ConfigType) => local(d).format(timeFormat.value),
    /** "29.11.2026 14:30", for a title next to `ago`. */
    datetime: (d?: ConfigType) => local(d).format(`${dateFormat.value} ${timeFormat.value}`),
    /** "November 29, 2026", for headings. */
    long: (d?: ConfigType) => local(d).format('LL'),
    /** "2026-11-29" in the user's zone: for grouping by day and for date fields. */
    day: (d?: ConfigType) => local(d).format('YYYY-MM-DD'),
    /** "3 days ago". */
    ago: (d?: ConfigType) => dayjs(d).fromNow(),
  }
})
