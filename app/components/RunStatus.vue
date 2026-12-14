<script setup lang="ts">
import { mdiCancel, mdiCheckCircle, mdiCircleOutline, mdiClockOutline, mdiCloseCircle, mdiDebugStepOver, mdiProgressClock } from '@mdi/js'

// A CI run's, job's or step's state as an icon (server/utils/actions.ts JobStatus; a step's result is one of the done ones).
const props = withDefaults(defineProps<{ status?: string | null, size?: number | string }>(), { status: null, size: 18 })

const { t } = useI18n({ useScope: 'local' })

const LOOK: Record<string, { icon: string, color?: string, label: string }> = {
  blocked: { icon: mdiCircleOutline, label: t('Waiting for the jobs it needs') },
  waiting: { icon: mdiClockOutline, color: 'warning', label: t('Waiting for a runner') },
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

<i18n lang="json">
{
  "en": {
    "Cancelled": "Cancelled",
    "Failed": "Failed",
    "Running": "Running",
    "Skipped": "Skipped",
    "Successful": "Successful",
    "Waiting for a runner": "Waiting for a runner",
    "Waiting for the jobs it needs": "Waiting for the jobs it needs"
  },
  "sl": {
    "Cancelled": "Preklicano",
    "Failed": "Ni uspelo",
    "Running": "V teku",
    "Skipped": "Preskočeno",
    "Successful": "Uspešno",
    "Waiting for a runner": "Čaka na izvajalca",
    "Waiting for the jobs it needs": "Čaka na opravila, ki jih potrebuje"
  }
}
</i18n>
