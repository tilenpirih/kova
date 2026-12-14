import type { ConfigType } from 'dayjs'
import { defineStore } from 'pinia'

// Dates and times as each person wants them (Settings → Preferences), as in DAS-PDR: everything is stored in UTC and
// shown in the user's time zone, else the browser's. The browser's zone is kept in a cookie so the server renders in
// it too and the page doesn't change on hydration (the very first visit renders UTC on both sides, then switches).

export const DATE_FORMATS = ['DD.MM.YYYY', 'YYYY-MM-DD', 'DD/MM/YYYY', 'MM/DD/YYYY'] as const
export type TimeFormat = 'HH:mm' | 'hh:mm A'
interface TimeFormatItem { value: TimeFormat, title: string }
export function timeFormats(): TimeFormatItem[] {
  return [
    { value: 'HH:mm', title: $t('24-hour (14:30)') },
    { value: 'hh:mm A', title: $t('12-hour (02:30 PM)') },
  ]
}

export const useDates = defineStore('dates', () => {
  const dayjs = useDayjs()
  const user = useUser()
  // Month names and "3 days ago" in the pages' language; per call, as dayjs's global locale is shared by every request.
  const { locale: language } = useNuxtApp().$i18n
  const browserTimezone = useCookie<string>('browser_timezone', { default: () => 'UTC', sameSite: 'lax', maxAge: 365 * 86_400 })

  const timezone = computed(() => user.value?.timezone || browserTimezone.value || 'UTC')
  const dateFormat = computed(() => user.value?.dateFormat || 'DD.MM.YYYY')
  const timeFormat = computed(() => user.value?.timeFormat || 'HH:mm')

  // "3 minutes ago" counts from the server's clock until the page has hydrated (the same text on both sides), then
  // from the browser's, every minute.
  const now = useState('dates-now', () => Date.now())

  /** Once the page has hydrated (plugins/dates.client.ts): the browser's time zone and clock from now on. */
  function hydrated() {
    const guessed = new Intl.DateTimeFormat().resolvedOptions().timeZone
    if (guessed && guessed !== browserTimezone.value)
      browserTimezone.value = guessed
    now.value = Date.now()
    setInterval(() => now.value = Date.now(), 60_000)
  }

  /**
   * A UTC instant as the wall clock in the user's zone, for formatting and calendar arithmetic (startOf('month'),
   * add(7, 'day')). Its own offset reads UTC, so never turn it back into an instant: toUtc does that. zoneOffset, not
   * dayjs's tz(): that builds an Intl formatter per call (14 ms of a blame's render) and shifts in the browser's own
   * zone, an hour off on days that zone changes its clocks.
   */
  const local = (date?: ConfigType, zone = timezone.value) => {
    const ms = dayjs(date).valueOf()
    return dayjs.utc(ms + zoneOffset(ms, zone) * 60_000)
  }
  /** A wall-clock date and time typed in the user's zone (a date field, a time field), as a UTC ISO string. */
  const toUtc = (date: string, time = '00:00') => dayjs.utc(wallToUtc(date, time, timezone.value)).format('YYYY-MM-DDTHH:mm:ss[Z]')

  return {
    timezone,
    dateFormat,
    timeFormat,
    hydrated,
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
    long: (d?: ConfigType) => local(d).locale(language.value).format('LL'),
    /** "2026-11-29" in the user's zone: for grouping by day and for date fields. */
    day: (d?: ConfigType) => local(d).format('YYYY-MM-DD'),
    /** "3 days ago". */
    // Something newer than the clock's last tick is "a few seconds ago", not "in a few seconds".
    ago: (d?: ConfigType) => dayjs(d).locale(language.value).from(Math.max(now.value, dayjs(d).valueOf())),
  }
})
