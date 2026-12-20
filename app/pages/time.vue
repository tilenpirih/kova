<script setup lang="ts">
import { mdiStop, mdiTimerOutline } from '@mdi/js'

definePageMeta({ middleware: 'auth' })
useHead({ title: t('Time tracking') })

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
      {{ t('Time tracking') }}
    </h1>
    <app-card v-if="timer" variant="tonal" color="primary">
      <div class="flex flex-wrap items-center gap-3 p-4">
        <app-icon :icon="mdiTimerOutline" size="32" />
        <div class="flex-1 min-w-0">
          <div class="text-headline-small font-code">
            {{ elapsed ? formatDuration(elapsed, { clock: true }) : '…' }}
          </div>
          <nuxt-link :to="repoPath(timer.owner, timer.repo, 'issues', String(timer.number))" class="text-body-medium">
            {{ timer.owner }}/{{ timer.repo }}#{{ timer.number }} {{ timer.title }}
          </nuxt-link>
        </div>
        <app-btn :prepend-icon="mdiStop" color="error" variant="flat" :text="t('Stop')" @click="stop" />
      </div>
    </app-card>
    <p class="text-body-medium text-medium-emphasis">
      {{ t('Time from every repository you work on: your own, and your teams\' if you can push to them.') }}
    </p>
    <time-report />
  </div>
</template>
