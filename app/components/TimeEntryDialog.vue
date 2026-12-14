<script setup lang="ts">
import type { TimeEntry } from '#shared/types/issues'
import { mdiMagnify } from '@mdi/js'

// Time worked, typed in: a day, and either from–to times or a duration, and a note. New on an issue (`issue`), new
// on any issue picked here (neither), or a correction of an entry (`entry`). Times are the user's own clock
// (stores/dates.ts) and go to the server in UTC.
const props = defineProps<{
  issue?: { owner: string, repo: string, number: number, title?: string }
  entry?: TimeEntry
}>()
const emit = defineEmits<{ saved: [] }>()
const { t } = useI18n({ useScope: 'local' })
const { t: tg } = useI18n({ useScope: 'global' })

const open = defineModel<boolean>({ default: false })
const dates = useDates()

const form = reactive({ day: '', from: '', to: '', duration: '', note: '' })
const picked = ref<{ owner: string, repo: string, number: number, title: string, closed: number }>()
const search = ref('')
const { data: found } = useFetch('/api/issues', { query: { q: refDebounced(search, 250) }, server: false, immediate: false, default: () => [] })
const error = ref('')

watch(open, isOpen => {
  if (!isOpen)
    return
  error.value = ''
  picked.value = undefined
  const e = props.entry
  // Editing shows the entry as it is: its day, its start, when it ended.
  Object.assign(form, e
    ? { day: dates.day(e.startedAt), from: dates.local(e.startedAt).format('HH:mm'), to: e.seconds ? dates.local(e.startedAt).add(e.seconds, 'second').format('HH:mm') : '', duration: '', note: e.note }
    : { day: dates.day(), from: '', to: '', duration: '', note: '' })
})

/** Seconds worked: from–to (past midnight if `to` is earlier), else the duration typed. */
const seconds = computed(() => {
  if (form.from && form.to) {
    const [fh, fm] = form.from.split(':').map(Number)
    const [th, tm] = form.to.split(':').map(Number)
    const minutes = (th! * 60 + tm!) - (fh! * 60 + fm!)
    return (minutes <= 0 ? minutes + 1440 : minutes) * 60
  }
  return parseDuration(form.duration)
})
const target = computed(() => props.issue ?? picked.value ?? (props.entry?.issue && { ...props.entry.issue }))
const valid = computed(() => !!form.day && !!seconds.value && seconds.value >= 60 && seconds.value <= 86_400 && !!target.value)

async function save() {
  // Started at the "from" time, else 09:00 that day.
  const startedAt = dates.toUtc(form.day, form.from || '09:00')
  try {
    if (props.entry)
      await $fetch(`/api/time/${props.entry.id}`, { method: 'PATCH', body: { startedAt, seconds: seconds.value, note: form.note } })
    else
      await $fetch(`/api/repos/${target.value!.owner}/${target.value!.repo}/issues/${target.value!.number}/time`, { method: 'POST', body: { action: 'add', startedAt, seconds: seconds.value, note: form.note } })
    open.value = false
    emit('saved')
  }
  catch (e) {
    error.value = errorMessage(e)
  }
}
</script>

<template>
  <v-dialog v-model="open" max-width="460">
    <v-card :title="entry ? t('Edit time') : t('Add time worked')" :subtitle="target ? `${target.repo}#${target.number} ${target.title ?? ''}` : undefined">
      <v-form class="flex flex-col gap-3 px-4 pb-4" @submit.prevent="save">
        <v-alert v-if="error" type="error" variant="tonal" density="compact" :text="error" />
        <v-autocomplete
          v-if="!issue && !entry" v-model="picked" v-model:search="search" :items="found" :item-title="(i: { repo: string, number: number, title: string }) => `${i.repo}#${i.number} ${i.title}`"
          return-object :prepend-inner-icon="mdiMagnify" :label="tg('Issue')" :placeholder="t('Search by title or #number')" no-filter hide-details
        />
        <date-field v-model="form.day" :label="t('Day')" hide-details />
        <div class="flex items-start gap-2">
          <time-field v-model="form.from" :label="tg('From')" hide-details />
          <span class="text-medium-emphasis pt-4">–</span>
          <time-field v-model="form.to" :label="t('To')" hide-details />
        </div>
        <v-text-field
          v-if="!(form.from && form.to)" v-model="form.duration" :label="t('Or how long')" placeholder="1h 30m, 90m, 1.5h"
          :error="!!form.duration && parseDuration(form.duration) === undefined" hide-details
        />
        <p class="text-body-medium text-medium-emphasis">
          {{ seconds ? formatDuration(seconds) : t('Enter from–to, or how long') }} · {{ t('times in {zone}', { zone: dates.timezone }) }}
        </p>
        <v-text-field v-model="form.note" :label="t('What was done (optional)')" hide-details />
        <div class="flex justify-end gap-2">
          <v-btn variant="text" :text="tg('Cancel')" @click="open = false" />
          <v-btn type="submit" color="primary" :disabled="!valid" :text="tg('Save')" />
        </div>
      </v-form>
    </v-card>
  </v-dialog>
</template>

<i18n lang="json">
{
  "en": {
    "Add time worked": "Add time worked",
    "Day": "Day",
    "Edit time": "Edit time",
    "Enter from–to, or how long": "Enter from–to, or how long",
    "Or how long": "Or how long",
    "Search by title or #number": "Search by title or #number",
    "To": "To",
    "What was done (optional)": "What was done (optional)",
    "times in {zone}": "times in {zone}"
  },
  "sl": {
    "Add time worked": "Dodaj opravljeni čas",
    "Day": "Dan",
    "Edit time": "Uredi čas",
    "Enter from–to, or how long": "Vnesite od–do ali koliko časa",
    "Or how long": "Ali koliko časa",
    "Search by title or #number": "Iskanje po naslovu ali #številki",
    "To": "Do",
    "What was done (optional)": "Kaj je bilo narejeno (neobvezno)",
    "times in {zone}": "časi v {zone}"
  }
}
</i18n>
