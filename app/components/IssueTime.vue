<script setup lang="ts">
import type { IssueDetail } from '#shared/types/issues'
import { mdiDeleteOutline, mdiPencilOutline, mdiPlay, mdiPlus, mdiStop, mdiTimerOutline } from '@mdi/js'

// An issue's time tracking: the stopwatch, time added by hand, the estimate, and who spent how much. For those who
// can write; the others see the total.
const props = defineProps<{ issue: IssueDetail, owner: string, name: string }>()
const emit = defineEmits<{ changed: [] }>()

const api = computed(() => `/api/repos/${props.owner}/${props.name}/issues/${props.issue.number}`)
const target = computed(() => ({ owner: props.owner, repo: props.name, number: props.issue.number, title: props.issue.title }))
const user = useUser()
const dates = useDates()
const { data: timer } = await useTimer()
const timing = computed(() => timer.value && timer.value.owner === props.owner && timer.value.repo === props.name && timer.value.number === props.issue.number)
// Started or stopped from the header's chip too: the entry shows, or goes.
watch(() => !!timing.value, () => emit('changed'))
const elapsed = useElapsed(() => timing.value ? timer.value!.startedAt : undefined)

const busy = ref(false)
async function track(action: 'start' | 'stop') {
  busy.value = true
  try {
    await $fetch(`${api.value}/time`, { method: 'POST', body: { action } })
    // `timing` turns, and its watch brings the issue's entries.
    await refreshNuxtData(['timer'])
  }
  catch (e) {
    toast.error(e)
  }
  finally {
    busy.value = false
  }
}

const estimateText = ref('')
const estimateShown = () => props.issue.estimateMinutes ? formatDuration(props.issue.estimateMinutes * 60) : ''
watch(estimateShown, text => estimateText.value = text, { immediate: true })
const wrongEstimate = computed(() => !!estimateText.value.trim() && parseDuration(estimateText.value) === undefined)
async function saveEstimate() {
  // Leaving the field as it was saves nothing, nor does what can't be read as a time: it stays, marked.
  if (estimateText.value.trim() === estimateShown() || wrongEstimate.value)
    return
  const seconds = parseDuration(estimateText.value)
  try {
    await $fetch(api.value, { method: 'PATCH', body: { estimateMinutes: seconds ? Math.max(1, Math.round(seconds / 60)) : null } })
    emit('changed')
  }
  catch (e) {
    toast.error(e)
  }
}

// Time typed in (from–to or a duration), new or a correction.
const adding = ref(false)
const editingEntry = ref<IssueDetail['time'][number]>()
const editOpen = computed({ get: () => !!editingEntry.value, set: open => !open && (editingEntry.value = undefined) })
async function remove(id: number) {
  if (!await confirmed({ title: t('Delete this entry?'), text: t('The time in it no longer counts.'), action: t('Delete') }))
    return
  await $fetch(`/api/time/${id}`, { method: 'DELETE' }).catch(toast.error)
  emit('changed')
}

const byPerson = computed(() => {
  const totals = new Map<string, number>()
  // A running stopwatch counts once stopped: its button shows it till then.
  for (const entry of props.issue.time) {
    if (entry.seconds !== null)
      totals.set(entry.user, (totals.get(entry.user) ?? 0) + entry.seconds)
  }
  return [...totals].sort((a, b) => b[1] - a[1])
})
</script>

<template>
  <v-card v-if="issue.canWrite" variant="outlined" class="border-outline-variant">
    <div class="flex items-center gap-2 px-4 pt-3">
      <v-icon :icon="mdiTimerOutline" />
      <span class="text-title-small">{{ t('Time tracking') }}</span>
    </div>
    <div class="flex flex-col gap-3 p-4">
      <v-btn
        v-if="timing" :prepend-icon="mdiStop" color="error" variant="flat" block :disabled="busy"
        :text="`${t('Stop')} · ${elapsed ? formatDuration(elapsed, { clock: true }) : '…'}`" @click="track('stop')"
      />
      <v-btn v-else :prepend-icon="mdiPlay" color="primary" variant="flat" block :disabled="busy" :text="t('Start timer')" @click="track('start')" />

      <div v-if="issue.spentSeconds || issue.estimateMinutes" class="flex justify-between text-body-medium">
        <span>{{ t('Spent') }}</span>
        <b>{{ formatDuration(issue.spentSeconds) }}</b>
      </div>
      <v-progress-linear
        v-if="issue.estimateMinutes" :model-value="issue.spentSeconds / 60 / issue.estimateMinutes * 100" rounded height="6"
        :color="issue.spentSeconds / 60 > issue.estimateMinutes ? 'error' : 'primary'" :aria-label="t('Spent of the estimate')"
      />
      <v-text-field
        v-model="estimateText" :label="t('Estimate')" placeholder="4h, 1h 30m" density="compact" :hide-details="!wrongEstimate"
        :error-messages="wrongEstimate ? t('As 4h, 90m or 1h 30m') : undefined" @blur="saveEstimate" @keydown.enter="($event.target as HTMLElement).blur()"
      />

      <v-btn :prepend-icon="mdiPlus" variant="tonal" :text="t('Add time worked')" @click="adding = true" />

      <template v-if="byPerson.length">
        <v-divider />
        <div v-for="[person, seconds] in byPerson" :key="person" class="flex items-center gap-2 text-body-medium">
          <user-avatar :name="person" :size="22" />
          <nuxt-link :to="`/${person}`" class="text-primary flex-1 min-w-0 truncate">{{ person }}</nuxt-link>
          <span>{{ formatDuration(seconds) }}</span>
        </div>
        <details class="text-body-small">
          <summary class="cursor-pointer text-medium-emphasis">
            {{ t('{count} entry | {count} entries', issue.time.length) }}
          </summary>
          <div v-for="entry in issue.time" :key="entry.id" class="flex items-center gap-1 py-1 hairline-b">
            <span class="flex-1 min-w-0">
              <b>{{ entry.user }}</b> {{ entry.seconds === null ? t('running') : formatDuration(entry.seconds) }}
              <span class="text-medium-emphasis"> · {{ dates.date(entry.startedAt) }} {{ dates.time(entry.startedAt) }}</span>
              <span v-if="entry.note" class="block text-medium-emphasis truncate" :title="entry.note">{{ entry.note }}</span>
            </span>
            <template v-if="entry.user === user?.name && entry.seconds !== null">
              <v-btn :icon="mdiPencilOutline" size="x-small" variant="text" :aria-label="t('Edit entry')" @click="editingEntry = entry" />
              <v-btn :icon="mdiDeleteOutline" size="x-small" variant="text" :aria-label="t('Delete entry')" @click="remove(entry.id)" />
            </template>
          </div>
        </details>
      </template>
    </div>
    <time-entry-dialog v-model="adding" :issue="target" @saved="emit('changed')" />
    <time-entry-dialog v-model="editOpen" :entry="editingEntry && { ...editingEntry, issue: target }" @saved="emit('changed')" />
  </v-card>
  <div v-else-if="issue.spentSeconds" class="text-body-medium flex items-center gap-2">
    <v-icon :icon="mdiTimerOutline" size="18" /> {{ t('{time} tracked', { time: formatDuration(issue.spentSeconds) }) }}
  </div>
</template>
