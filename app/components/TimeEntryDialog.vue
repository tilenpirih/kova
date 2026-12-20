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
  <app-dialog v-model="open" max-width="460">
    <app-card :title="entry ? t('Edit time') : t('Add time worked')" :subtitle="target ? `${target.repo}#${target.number} ${target.title ?? ''}` : undefined">
      <form novalidate class="flex flex-col gap-3 px-4 pb-4" @submit.prevent="save">
        <app-alert v-if="error" type="error" variant="tonal" density="compact" :text="error" />
        <app-select
          v-if="!issue && !entry"
          v-model="picked" v-model:search="search" autocomplete :items="found" :item-title="(i: { repo: string, number: number, title: string }) => `${i.repo}#${i.number} ${i.title}`"
          return-object :prepend-inner-icon="mdiMagnify" :label="t('Issue')" :placeholder="t('Search by title or #number')" no-filter hide-details
        />
        <date-field v-model="form.day" :label="t('Day')" hide-details />
        <div class="flex items-start gap-2">
          <time-field v-model="form.from" :label="t('From')" hide-details />
          <span class="text-medium-emphasis pt-4">–</span>
          <time-field v-model="form.to" :label="t('To')" hide-details />
        </div>
        <app-text-field
          v-if="!(form.from && form.to)" v-model="form.duration" :label="t('Or how long')" placeholder="1h 30m, 90m, 1.5h"
          :error="!!form.duration && parseDuration(form.duration) === undefined" hide-details
        />
        <p class="text-body-medium text-medium-emphasis">
          {{ seconds ? formatDuration(seconds) : t('Enter from–to, or how long') }} · {{ t('times in {zone}', { zone: dates.timezone }) }}
        </p>
        <app-text-field v-model="form.note" :label="t('What was done (optional)')" hide-details />
        <div class="flex justify-end gap-2">
          <app-btn variant="text" :text="t('Cancel')" @click="open = false" />
          <app-btn type="submit" color="primary" :disabled="!valid" :text="t('Save')" />
        </div>
      </form>
    </app-card>
  </app-dialog>
</template>
