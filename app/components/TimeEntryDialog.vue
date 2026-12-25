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

const open = defineModel<boolean>({ default: false })
const dates = useDates()

const form = reactive({ day: '', from: '', to: '', duration: '', note: '' })
const picked = ref<{ owner: string, repo: string, number: number, title: string, closed: number }>()
const search = ref('')
const { data: found } = useFetch('/api/issues', { query: { q: refDebounced(search, 250) }, server: false, immediate: false, default: () => [] })
const error = ref('')
// The times as the form opened with them: an entry whose times nobody touched keeps them to the second, and one of
// 30 seconds (from and to the same minute) or of 30 hours stays that long.
const opened = reactive({ day: '', from: '', to: '' })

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
  Object.assign(opened, { day: form.day, from: form.from, to: form.to })
})
const sameLength = computed(() => !!props.entry?.seconds && form.from === opened.from && form.to === opened.to)

/** Seconds worked: from–to (past midnight if `to` is earlier), else the duration typed. */
const seconds = computed(() => {
  if (sameLength.value)
    return props.entry!.seconds!
  if (form.from && form.to) {
    const [fh, fm] = form.from.split(':').map(Number)
    const [th, tm] = form.to.split(':').map(Number)
    const minutes = (th! * 60 + tm!) - (fh! * 60 + fm!)
    return (minutes <= 0 ? minutes + 1440 : minutes) * 60
  }
  return parseDuration(form.duration)
})
const target = computed(() => props.issue ?? picked.value ?? (props.entry?.issue && { ...props.entry.issue }))
const valid = computed(() => !!form.day && !!target.value && (sameLength.value || (!!seconds.value && seconds.value >= 60 && seconds.value <= 86_400)))

async function save() {
  // Started at the "from" time, else 09:00 that day.
  const startedAt = dates.toUtc(form.day, form.from || '09:00')
  try {
    if (props.entry) {
      const moved = form.day !== opened.day || form.from !== opened.from
      await $fetch(`/api/time/${props.entry.id}`, { method: 'PATCH', body: { startedAt: moved ? startedAt : undefined, seconds: sameLength.value ? undefined : seconds.value, note: form.note } })
    }
    else {
      await $fetch(`/api/repos/${target.value!.owner}/${target.value!.repo}/issues/${target.value!.number}/time`, { method: 'POST', body: { action: 'add', startedAt, seconds: seconds.value, note: form.note } })
    }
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
          return-object :prepend-inner-icon="mdiMagnify" :label="t('Issue')" :placeholder="t('Search by title or #number')" no-filter hide-details
        />
        <date-field v-model="form.day" :label="t('Day')" hide-details />
        <div class="flex items-start gap-2">
          <time-field v-model="form.from" :label="t('From')" hide-details />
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
        <div class="flex flex-wrap justify-end gap-2">
          <v-btn variant="text" :text="t('Cancel')" @click="open = false" />
          <v-btn type="submit" color="primary" :disabled="!valid" :text="t('Save')" />
        </div>
      </v-form>
    </v-card>
  </v-dialog>
</template>
