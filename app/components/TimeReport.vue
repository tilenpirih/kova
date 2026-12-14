<script setup lang="ts">
import type { LocationQueryRaw } from 'vue-router'
import type { TimeEntry } from '#shared/types/issues'
import { mdiDeleteOutline, mdiDownload, mdiPencilOutline, mdiPlus } from '@mdi/js'

// Who worked how long on what: tracked time filtered by organization or repo, person and days, summed by person,
// issue, repository or day, and exported as CSV for payroll or invoices. Your own entries can be corrected here.
const props = defineProps<{ repo?: string }>()
const { t } = useI18n({ useScope: 'local' })
const { t: tg } = useI18n({ useScope: 'global' })

const user = useUser()
const dates = useDates()
const dayjs = useDayjs()

// The filters are in the URL (?from, ?to, ?owner, ?user, ?by), so a report can be linked or bookmarked. Days in the
// user's time zone; the API gets them as UTC instants (to: the start of the day after). ?from= (empty): no bound.
const route = useRoute()
const router = useRouter()
const DEFAULTS = { from: dates.local().startOf('month').format('YYYY-MM-DD'), to: dates.day(), owner: null, user: null, by: 'user' } as const
interface Filters { from: string | null, to: string | null, owner: string | null, user: string | null, by: 'user' | 'issue' | 'repo' | 'day' }
const filters = computed(() => {
  const read = <K extends keyof Filters>(key: K): Filters[K] => {
    const v = route.query[key]
    return (typeof v === 'string' ? v || null : DEFAULTS[key]) as Filters[K]
  }
  return { from: read('from'), to: read('to'), owner: read('owner'), user: read('user'), by: read('by') ?? 'user' } satisfies Filters
})
function setFilters(change: Partial<Filters>) {
  const query: Record<string, unknown> = { ...route.query }
  for (const [key, value] of Object.entries(change) as [keyof Filters, string | null | undefined][])
    query[key] = value === DEFAULTS[key] ? undefined : value ?? ''
  router.replace({ path: route.path, query: query as LocationQueryRaw })
}
const group = computed({ get: () => filters.value.by, set: by => setFilters({ by }) })

// The periods people ask for: mostly "last month", for billing. Weeks start on Monday.
const day = (d: ReturnType<typeof dates.local>) => d.format('YYYY-MM-DD')
function periods() {
  const today = dates.local()
  const monday = today.subtract((today.day() + 6) % 7, 'day')
  const lastMonth = today.subtract(1, 'month')
  return [
    { title: t('This week'), from: day(monday), to: day(today) },
    { title: t('Last week'), from: day(monday.subtract(7, 'day')), to: day(monday.subtract(1, 'day')) },
    { title: t('This month'), from: day(today.startOf('month')), to: day(today) },
    { title: t('Last month'), from: day(lastMonth.startOf('month')), to: day(lastMonth.endOf('month')) },
    { title: t('Last 30 days'), from: day(today.subtract(29, 'day')), to: day(today) },
    { title: t('This year'), from: day(today.startOf('year')), to: day(today) },
  ]
}
const PERIODS = periods()
const period = computed(() => PERIODS.find(p => p.from === filters.value.from && p.to === filters.value.to)?.title)
function pickPeriod(title: string) {
  const { from, to } = PERIODS.find(p => p.title === title)!
  setFilters({ from, to })
}

// An hourly rate, to see what the time is worth (kept in a cookie for next time; not stored on the server).
const rate = useCookie<number | null>('time_rate', { default: () => null, maxAge: 365 * 86_400 })
const currency = useCookie<string>('time_currency', { default: () => 'EUR', maxAge: 365 * 86_400 })
const money = computed(() => new Intl.NumberFormat(undefined, { style: 'currency', currency: currency.value }))
const hours = (seconds: number) => (seconds / 3600).toFixed(2)
const amount = (seconds: number) => rate.value ? money.value.format(seconds / 3600 * rate.value) : ''
const query = computed(() => ({
  from: filters.value.from ? dates.toUtc(filters.value.from) : undefined,
  // Up to the next day's midnight there (a day is 23 or 25 hours when the clocks change).
  to: filters.value.to ? dates.toUtc(dayjs(filters.value.to).add(1, 'day').format('YYYY-MM-DD')) : undefined,
  repo: props.repo,
  owner: props.repo ? undefined : filters.value.owner ?? undefined,
  user: filters.value.user ?? undefined,
}))
// Keyed, so the time page can refresh it after stopping the timer.
const { data: entries, refresh } = await useFetch<TimeEntry[]>('/api/time', { key: 'time-report', query, default: () => [] })
const { data: orgs } = await useFetch('/api/me/orgs', { immediate: !props.repo, default: () => [] })

const people = computed(() => [...new Set(entries.value.map(e => e.user))].sort())
const total = computed(() => entries.value.reduce((sum, e) => sum + (e.seconds ?? 0), 0))
function keyOf(e: TimeEntry) {
  return ({
    user: e.user,
    issue: `${e.issue!.owner}/${e.issue!.repo}#${e.issue!.number} ${e.issue!.title}`,
    repo: `${e.issue!.owner}/${e.issue!.repo}`,
    day: dates.day(e.startedAt),
  })[group.value]
}
const groups = computed(() => {
  const map = new Map<string, { seconds: number, entries: TimeEntry[] }>()
  for (const e of entries.value) {
    const g = map.get(keyOf(e)) ?? { seconds: 0, entries: [] }
    g.seconds += e.seconds ?? 0
    g.entries.push(e)
    map.set(keyOf(e), g)
  }
  return [...map].sort((a, b) => group.value === 'day' ? b[0].localeCompare(a[0]) : b[1].seconds - a[1].seconds)
})

const adding = ref(false)
const editing = ref<TimeEntry>()
const editOpen = computed({ get: () => !!editing.value, set: open => !open && (editing.value = undefined) })
async function remove(id: number) {
  await $fetch(`/api/time/${id}`, { method: 'DELETE' })
  await refresh()
}

function exportCsv() {
  const cell = (v: string | number) => `"${String(v).replace(/"/g, '""')}"`
  const rows = [
    [t('Date'), t('Start'), t('Person'), tg('Repository'), tg('Issue'), tg('Title'), t('Hours'), ...(rate.value ? [t('Amount ({currency})', { currency: currency.value })] : []), t('Note')],
    ...entries.value.map(e => [
      dates.day(e.startedAt),
      dates.local(e.startedAt).format('HH:mm'),
      e.user,
      `${e.issue!.owner}/${e.issue!.repo}`,
      e.issue!.number,
      e.issue!.title,
      hours(e.seconds ?? 0),
      ...(rate.value ? [((e.seconds ?? 0) / 3600 * rate.value).toFixed(2)] : []),
      e.note,
    ]),
  ]
  const url = URL.createObjectURL(new Blob([rows.map(r => r.map(cell).join(',')).join('\n')], { type: 'text/csv' }))
  const a = Object.assign(document.createElement('a'), { href: url, download: `time-${filters.value.from ?? 'start'}-${filters.value.to ?? 'now'}.csv` })
  a.click()
  URL.revokeObjectURL(url)
}
</script>

<template>
  <div class="flex flex-col gap-3">
    <v-chip-group :model-value="period" mandatory selected-class="text-primary" class="py-0" @update:model-value="(title: string) => pickPeriod(title)">
      <v-chip v-for="p in PERIODS" :key="p.title" :value="p.title" :text="p.title" variant="outlined" filter />
    </v-chip-group>
    <!-- Fields at their own width, wrapping to a new line rather than squeezing until a date doesn't fit. -->
    <div class="grid gap-2 grid-cols-2 sm:flex sm:flex-wrap sm:items-center">
      <date-field :model-value="filters.from" :label="tg('From')" density="compact" hide-details class="sm:flex-none sm:w-44" @update:model-value="(from?: string | null) => setFilters({ from })" />
      <date-field :model-value="filters.to" :label="t('To')" density="compact" hide-details class="sm:flex-none sm:w-44" @update:model-value="(to?: string | null) => setFilters({ to })" />
      <v-select
        v-if="!repo" :model-value="filters.owner" :items="[user!.name, ...orgs.map(o => o.name)]" :label="t('Organization')" clearable
        density="compact" hide-details class="sm:flex-none sm:w-48" @update:model-value="(owner: string | null) => setFilters({ owner })"
      />
      <v-select
        :model-value="filters.user" :items="people" :label="t('Person')" clearable density="compact" hide-details class="sm:flex-none sm:w-44"
        @update:model-value="(user: string | null) => setFilters({ user })"
      />
      <v-btn-toggle v-model="group" mandatory density="compact" variant="outlined" divided color="primary" class="col-span-2 overflow-x-auto">
        <v-btn value="user" :text="t('Person')" />
        <v-btn value="issue" :text="tg('Issue')" />
        <v-btn v-if="!repo" value="repo" :text="t('Repo')" />
        <v-btn value="day" :text="t('Day')" />
      </v-btn-toggle>
      <v-spacer class="hidden sm:block" />
      <div class="col-span-2 flex gap-2">
        <v-btn :prepend-icon="mdiPlus" color="primary" variant="tonal" :text="t('Add time')" class="flex-1 sm:flex-none" @click="adding = true" />
        <v-btn :prepend-icon="mdiDownload" variant="outlined" :disabled="!entries.length" text="CSV" @click="exportCsv" />
      </div>
    </div>

    <v-card variant="outlined" class="border-outline-variant">
      <div class="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3 hairline-b">
        <span class="text-title-medium">{{ t('Total') }}</span>
        <span class="text-body-medium text-medium-emphasis">{{ hours(total) }} h</span>
        <v-spacer />
        <div class="flex items-center gap-2">
          <v-number-input
            v-model="rate" :min="0" :step="5" :precision="null" control-variant="stacked" :placeholder="t('Rate')" density="compact" hide-details
            class="w-36" suffix="/ h" :aria-label="t('Hourly rate')"
          />
          <v-select v-model="currency" :items="['EUR', 'USD', 'GBP', 'CHF']" density="compact" hide-details class="w-28 flex-none" :aria-label="t('Currency')" />
        </div>
        <div class="text-right">
          <div class="text-title-large">
            {{ formatDuration(total) }}
          </div>
          <div v-if="rate" class="text-title-small text-primary">
            {{ amount(total) }}
          </div>
        </div>
      </div>
      <v-expansion-panels v-if="groups.length" variant="accordion" flat>
        <v-expansion-panel v-for="[key, g] in groups" :key="key">
          <v-expansion-panel-title>
            <div class="flex w-full items-center gap-3 pr-2 min-w-0">
              <user-avatar v-if="group === 'user'" :name="key" :size="26" />
              <span class="flex-1 truncate">{{ group === 'day' ? dates.long(dates.toUtc(key, '12:00')) : key }}</span>
              <span class="hidden sm:inline text-body-small text-medium-emphasis">{{ g.entries.length }} {{ g.entries.length === 1 ? 'entry' : 'entries' }}</span>
              <v-progress-linear :model-value="g.seconds / total * 100" color="primary" rounded height="6" class="hidden sm:block max-w-32" />
              <span class="text-right whitespace-nowrap">
                <b>{{ formatDuration(g.seconds) }}</b>
                <span class="block text-body-small text-medium-emphasis">{{ hours(g.seconds) }} h<template v-if="rate"> · {{ amount(g.seconds) }}</template></span>
              </span>
            </div>
          </v-expansion-panel-title>
          <v-expansion-panel-text>
            <div class="flex flex-col">
              <div v-for="e in g.entries" :key="e.id" class="time-row hairline-b">
                <span class="text-medium-emphasis whitespace-nowrap">{{ dates.date(e.startedAt) }} {{ dates.time(e.startedAt) }}</span>
                <span>{{ e.user }}</span>
                <span class="min-w-0">
                  <nuxt-link :to="repoPath(e.issue!.owner, e.issue!.repo, 'issues', String(e.issue!.number))" class="text-primary">{{ e.issue!.repo }}#{{ e.issue!.number }}</nuxt-link>
                  {{ e.issue!.title }}
                  <span v-if="e.note" class="block text-body-small text-medium-emphasis">{{ e.note }}</span>
                </span>
                <b class="text-right whitespace-nowrap">{{ formatDuration(e.seconds ?? 0) }}</b>
                <span class="flex justify-end">
                  <template v-if="e.user === user?.name">
                    <v-btn :icon="mdiPencilOutline" size="x-small" variant="text" :aria-label="t('Edit entry')" @click="editing = e" />
                    <v-btn :icon="mdiDeleteOutline" size="x-small" variant="text" :aria-label="t('Delete entry')" @click="remove(e.id)" />
                  </template>
                </span>
              </div>
            </div>
          </v-expansion-panel-text>
        </v-expansion-panel>
      </v-expansion-panels>
      <p v-else class="px-4 py-6 text-body-medium text-medium-emphasis">
        {{ t('No time tracked in these days. Start the timer on an issue, or add time worked.') }}
      </p>
    </v-card>
    <time-entry-dialog v-model="adding" @saved="refresh" />
    <time-entry-dialog v-model="editOpen" :entry="editing" @saved="refresh" />
  </div>
</template>

<style scoped>
/* A table on wide screens, stacked on phones. */
.time-row {
  display: grid;
  grid-template-columns: 9rem 6rem minmax(0, 1fr) 5rem 4.5rem;
  gap: 0.75rem;
  align-items: center;
  padding: 0.4rem 0;
}
/* Phones: the issue on a line of its own, then when, how long and the buttons. */
@media (max-width: 599px) {
  .time-row {
    grid-template-columns: minmax(0, 1fr) auto auto;
    grid-template-areas: 'issue issue issue' 'when spent actions';
    gap: 0.25rem 0.75rem;
  }
  .time-row > :nth-child(1) {
    grid-area: when;
  }
  .time-row > :nth-child(2) {
    display: none;
  }
  .time-row > :nth-child(3) {
    grid-area: issue;
  }
  .time-row > :nth-child(4) {
    grid-area: spent;
  }
  .time-row > :nth-child(5) {
    grid-area: actions;
  }
}
</style>

<i18n lang="json">
{
  "en": {
    "Add time": "Add time",
    "Amount ({currency})": "Amount ({currency})",
    "Currency": "Currency",
    "Date": "Date",
    "Day": "Day",
    "Delete entry": "Delete entry",
    "Edit entry": "Edit entry",
    "Hourly rate": "Hourly rate",
    "Hours": "Hours",
    "Last 30 days": "Last 30 days",
    "Last month": "Last month",
    "Last week": "Last week",
    "No time tracked in these days. Start the timer on an issue, or add time worked.": "No time tracked in these days. Start the timer on an issue, or add time worked.",
    "Note": "Note",
    "Organization": "Organization",
    "Person": "Person",
    "Rate": "Rate",
    "Repo": "Repo",
    "Start": "Start",
    "This month": "This month",
    "This week": "This week",
    "This year": "This year",
    "To": "To",
    "Total": "Total"
  },
  "sl": {
    "Add time": "Dodaj čas",
    "Amount ({currency})": "Znesek ({currency})",
    "Currency": "Valuta",
    "Date": "Datum",
    "Day": "Dan",
    "Delete entry": "Izbriši vnos",
    "Edit entry": "Uredi vnos",
    "Hourly rate": "Urna postavka",
    "Hours": "Ure",
    "Last 30 days": "Zadnjih 30 dni",
    "Last month": "Prejšnji mesec",
    "Last week": "Prejšnji teden",
    "No time tracked in these days. Start the timer on an issue, or add time worked.": "V teh dneh ni beleženega časa. Zaženite štoparico na zadevi ali dodajte opravljeni čas.",
    "Note": "Opomba",
    "Organization": "Organizacija",
    "Person": "Oseba",
    "Rate": "Postavka",
    "Repo": "Repozitorij",
    "Start": "Začetek",
    "This month": "Ta mesec",
    "This week": "Ta teden",
    "This year": "Letos",
    "To": "Do",
    "Total": "Skupaj"
  }
}
</i18n>
