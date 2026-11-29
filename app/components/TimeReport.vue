<script setup lang="ts">
import type { TimeEntry } from '#shared/types/issues'
import { mdiDownload } from '@mdi/js'

// Who worked how long on what: tracked time filtered by organization or repo, person and dates, summed by person,
// issue, repository or day, and exported as CSV for payroll or invoices.
const props = defineProps<{ repo?: string }>()
const user = useUser()

const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
const today = new Date()
const filters = reactive({
  from: iso(new Date(today.getFullYear(), today.getMonth(), 1)),
  to: iso(today),
  owner: null as string | null,
  user: null as string | null,
})
const group = ref<'user' | 'issue' | 'repo' | 'day'>('user')
const query = computed(() => ({ ...filters, repo: props.repo, owner: props.repo ? undefined : filters.owner ?? undefined, user: filters.user ?? undefined }))
// Keyed, so the time page can refresh it after stopping the timer.
const { data: entries } = await useFetch<TimeEntry[]>('/api/time', { key: 'time-report', query, default: () => [] })
const { data: orgs } = await useFetch('/api/me/orgs', { immediate: !props.repo, default: () => [] })

const people = computed(() => [...new Set(entries.value.map(e => e.user))].sort())
const total = computed(() => entries.value.reduce((sum, e) => sum + (e.seconds ?? 0), 0))
function keyOf(e: TimeEntry) {
  return ({
    user: e.user,
    issue: `${e.issue!.owner}/${e.issue!.repo}#${e.issue!.number} ${e.issue!.title}`,
    repo: `${e.issue!.owner}/${e.issue!.repo}`,
    day: e.startedAt.slice(0, 10),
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

function exportCsv() {
  const cell = (v: string | number) => `"${String(v).replace(/"/g, '""')}"`
  const rows = [
    ['Date', 'Person', 'Repository', 'Issue', 'Title', 'Hours', 'Note'],
    ...entries.value.map(e => [e.startedAt.slice(0, 10), e.user, `${e.issue!.owner}/${e.issue!.repo}`, e.issue!.number, e.issue!.title, ((e.seconds ?? 0) / 3600).toFixed(2), e.note]),
  ]
  const url = URL.createObjectURL(new Blob([rows.map(r => r.map(cell).join(',')).join('\n')], { type: 'text/csv' }))
  const a = Object.assign(document.createElement('a'), { href: url, download: `time-${filters.from}-${filters.to}.csv` })
  a.click()
  URL.revokeObjectURL(url)
}
</script>

<template>
  <div class="flex flex-col gap-3">
    <div class="flex flex-wrap items-center gap-2">
      <v-text-field v-model="filters.from" type="date" label="From" density="compact" hide-details class="max-w-44" />
      <v-text-field v-model="filters.to" type="date" label="To" density="compact" hide-details class="max-w-44" />
      <v-select
        v-if="!repo" v-model="filters.owner" :items="[user!.name, ...orgs.map(o => o.name)]" label="Organization or user" clearable
        density="compact" hide-details class="max-w-56"
      />
      <v-select v-model="filters.user" :items="people" label="Person" clearable density="compact" hide-details class="max-w-48" />
      <v-btn-toggle v-model="group" mandatory density="compact" variant="outlined" divided color="primary">
        <v-btn value="user" text="By person" />
        <v-btn value="issue" text="By issue" />
        <v-btn v-if="!repo" value="repo" text="By repo" />
        <v-btn value="day" text="By day" />
      </v-btn-toggle>
      <v-spacer />
      <v-btn :prepend-icon="mdiDownload" variant="outlined" :disabled="!entries.length" text="CSV" @click="exportCsv" />
    </div>

    <v-card variant="outlined" class="border-outline-variant">
      <div class="flex items-center justify-between px-4 py-3 hairline-b">
        <span class="text-title-medium">Total</span>
        <span class="text-title-large">{{ formatDuration(total) }}</span>
      </div>
      <v-expansion-panels v-if="groups.length" variant="accordion" flat>
        <v-expansion-panel v-for="[key, g] in groups" :key="key">
          <v-expansion-panel-title>
            <div class="flex w-full items-center gap-3 pr-2">
              <span class="flex-1 truncate">{{ group === 'day' ? authorDay(`${key}T00:00:00Z`) : key }}</span>
              <span class="text-body-small text-medium-emphasis">{{ g.entries.length }} entries</span>
              <v-progress-linear :model-value="g.seconds / total * 100" color="primary" rounded height="6" class="max-w-32" />
              <b class="w-20 text-right">{{ formatDuration(g.seconds) }}</b>
            </div>
          </v-expansion-panel-title>
          <v-expansion-panel-text>
            <v-table density="compact">
              <tbody>
                <tr v-for="e in g.entries" :key="e.id">
                  <td class="whitespace-nowrap">
                    {{ e.startedAt.slice(0, 10) }}
                  </td>
                  <td>{{ e.user }}</td>
                  <td>
                    <nuxt-link :to="repoPath(e.issue!.owner, e.issue!.repo, 'issues', String(e.issue!.number))" class="text-primary">
                      {{ e.issue!.repo }}#{{ e.issue!.number }}
                    </nuxt-link> {{ e.issue!.title }}
                  </td>
                  <td class="text-medium-emphasis">
                    {{ e.note }}
                  </td>
                  <td class="text-right whitespace-nowrap">
                    {{ formatDuration(e.seconds ?? 0) }}
                  </td>
                </tr>
              </tbody>
            </v-table>
          </v-expansion-panel-text>
        </v-expansion-panel>
      </v-expansion-panels>
      <p v-else class="px-4 py-6 text-body-medium text-medium-emphasis">
        No time tracked in these dates. Start the timer on an issue, or add time worked there.
      </p>
    </v-card>
  </div>
</template>
