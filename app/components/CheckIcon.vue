<script setup lang="ts">
import type { CheckState } from '#shared/types/git'
import { mdiAlertCircle, mdiCheckCircle, mdiCloseCircle, mdiProgressClock } from '@mdi/js'

// A commit status (or several combined) as an icon: what an outside CI said.
const props = withDefaults(defineProps<{ state?: CheckState | null, size?: number | string }>(), { state: null, size: 16 })

const { t } = useI18n({ useScope: 'local' })

const LOOK = {
  success: { icon: mdiCheckCircle, color: 'success', label: t('Checks passed') },
  pending: { icon: mdiProgressClock, color: 'warning', label: t('Checks running') },
  failure: { icon: mdiCloseCircle, color: 'error', label: t('Checks failed') },
  error: { icon: mdiAlertCircle, color: 'error', label: t('Checks errored') },
}
const look = computed(() => props.state ? LOOK[props.state] : undefined)
</script>

<template>
  <v-icon v-if="look" :icon="look.icon" :color="look.color" :size="size" :aria-label="look.label" :title="look.label" />
</template>

<i18n lang="json">
{
  "en": {
    "Checks errored": "Checks errored",
    "Checks failed": "Checks failed",
    "Checks passed": "Checks passed",
    "Checks running": "Checks running"
  },
  "sl": {
    "Checks errored": "Preverjanja so javila napako",
    "Checks failed": "Preverjanja niso uspela",
    "Checks passed": "Preverjanja so uspela",
    "Checks running": "Preverjanja tečejo"
  }
}
</i18n>
