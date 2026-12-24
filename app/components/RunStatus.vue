<script setup lang="ts">
import { mdiAccountClockOutline, mdiCancel, mdiCheckCircle, mdiCircleOutline, mdiClockOutline, mdiCloseCircle, mdiDebugStepOver, mdiPauseCircleOutline, mdiProgressClock } from '@mdi/js'

// A CI run's, job's or step's state as an icon (server/utils/actions.ts JobStatus; a step's result is one of the done ones).
const props = withDefaults(defineProps<{ status?: string | null, size?: number | string }>(), { status: null, size: 18 })

const LOOK: Record<string, { icon: string, color?: string, label: string }> = {
  blocked: { icon: mdiCircleOutline, label: t('Waiting for the jobs it needs') },
  waiting: { icon: mdiClockOutline, color: 'warning', label: t('Waiting for a runner') },
  held: { icon: mdiAccountClockOutline, color: 'warning', label: t('Waiting for approval to run') },
  queued: { icon: mdiPauseCircleOutline, color: 'warning', label: t('Waiting for another run') },
  running: { icon: mdiProgressClock, color: 'warning', label: t('Running') },
  success: { icon: mdiCheckCircle, color: 'success', label: t('Successful') },
  failure: { icon: mdiCloseCircle, color: 'error', label: t('Failed') },
  cancelled: { icon: mdiCancel, label: t('Cancelled') },
  skipped: { icon: mdiDebugStepOver, label: t('Skipped') },
}
const look = computed(() => LOOK[props.status ?? 'blocked'] ?? LOOK.blocked!)
</script>

<template>
  <v-icon :icon="look.icon" :color="look.color" :size="size" :class="{ 'text-medium-emphasis': !look.color, 'animate-pulse': status === 'running' }" :aria-label="look.label" :title="look.label" />
</template>
