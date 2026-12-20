<script setup lang="ts">
import type { CheckState } from '#shared/types/git'
import { mdiAlertCircle, mdiCheckCircle, mdiCloseCircle, mdiProgressClock } from '@mdi/js'

// A commit status (or several combined) as an icon: what an outside CI said.
const props = withDefaults(defineProps<{ state?: CheckState | null, size?: number | string }>(), { state: null, size: 16 })

const LOOK = {
  success: { icon: mdiCheckCircle, color: 'success', label: t('Checks passed') },
  pending: { icon: mdiProgressClock, color: 'warning', label: t('Checks running') },
  failure: { icon: mdiCloseCircle, color: 'error', label: t('Checks failed') },
  error: { icon: mdiAlertCircle, color: 'error', label: t('Checks errored') },
}
const look = computed(() => props.state ? LOOK[props.state] : undefined)
</script>

<template>
  <app-icon v-if="look" :icon="look.icon" :color="look.color" :size="size" :aria-label="look.label" :title="look.label" />
</template>
