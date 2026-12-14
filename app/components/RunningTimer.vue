<script setup lang="ts">
import { mdiStop, mdiTimerOutline } from '@mdi/js'

const { t } = useI18n({ useScope: 'local' })

// The header's stopwatch chip: what's being timed and for how long, with a stop button.
const { data: timer } = await useTimer()
const elapsed = useElapsed(() => timer.value?.startedAt)
async function stop() {
  await $fetch('/api/me/timer', { method: 'DELETE' }).catch(toast.error)
  await refreshNuxtData(['timer'])
}
</script>

<template>
  <div v-if="timer" class="flex items-center gap-1 mr-2">
    <v-chip
      :to="repoPath(timer.owner, timer.repo, 'issues', String(timer.number))" :prepend-icon="mdiTimerOutline" color="primary" variant="tonal"
      :title="`${timer.owner}/${timer.repo}#${timer.number} ${timer.title}`"
    >
      <span class="font-code">{{ elapsed ? formatDuration(elapsed, { clock: true }) : '…' }}</span>
      <span class="hidden md:inline ml-2 max-w-48 truncate">#{{ timer.number }} {{ timer.title }}</span>
    </v-chip>
    <v-btn :icon="mdiStop" size="small" variant="text" color="error" :aria-label="t('Stop the timer')" @click="stop" />
  </div>
</template>

<i18n lang="json">
{
  "en": {
    "Stop the timer": "Stop the timer"
  },
  "sl": {
    "Stop the timer": "Ustavi štoparico"
  }
}
</i18n>
