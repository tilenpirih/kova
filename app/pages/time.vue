<script setup lang="ts">
import { mdiStop, mdiTimerOutline } from '@mdi/js'

const { t } = useI18n({ useScope: 'local' })
const { t: tg } = useI18n({ useScope: 'global' })

definePageMeta({ middleware: 'auth' })
useHead({ title: tg('Time tracking') })

const { data: timer } = await useTimer()
const elapsed = useElapsed(() => timer.value?.startedAt)
async function stop() {
  await $fetch('/api/me/timer', { method: 'DELETE' })
  await refreshNuxtData(['timer', 'time-report'])
}
</script>

<template>
  <div class="page-container py-6 flex flex-col gap-4">
    <h1 class="text-headline-small">
      {{ tg('Time tracking') }}
    </h1>
    <v-card v-if="timer" variant="tonal" color="primary">
      <div class="flex flex-wrap items-center gap-3 p-4">
        <v-icon :icon="mdiTimerOutline" size="32" />
        <div class="flex-1 min-w-0">
          <div class="text-headline-small font-code">
            {{ elapsed ? formatDuration(elapsed, { clock: true }) : '…' }}
          </div>
          <nuxt-link :to="repoPath(timer.owner, timer.repo, 'issues', String(timer.number))" class="text-body-medium">
            {{ timer.owner }}/{{ timer.repo }}#{{ timer.number }} {{ timer.title }}
          </nuxt-link>
        </div>
        <v-btn :prepend-icon="mdiStop" color="error" variant="flat" :text="t('Stop')" @click="stop" />
      </div>
    </v-card>
    <p class="text-body-medium text-medium-emphasis">
      {{ t('Time from every repository you work on: your own, and your teams\' if you can push to them.') }}
    </p>
    <time-report />
  </div>
</template>

<i18n lang="json">
{
  "en": {
    "Stop": "Stop",
    "Time from every repository you work on: your own, and your teams' if you can push to them.": "Time from every repository you work on: your own, and your teams' if you can push to them."
  },
  "sl": {
    "Stop": "Ustavi",
    "Time from every repository you work on: your own, and your teams' if you can push to them.": "Čas iz vseh repozitorijev, v katerih delate: vaših in vaših ekip, če lahko potiskate vanje."
  }
}
</i18n>
