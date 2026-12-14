<script setup lang="ts">
import type { CommitCheck } from '#shared/types/git'
import { mdiCircleOutline, mdiOpenInNew } from '@mdi/js'

// A commit's checks, one row each, with the CI's description and a link to its run. Required ones that haven't
// reported yet show as expected.
const props = withDefaults(defineProps<{ checks: CommitCheck[], required?: string[] }>(), { required: () => [] })

const { t } = useI18n({ useScope: 'local' })

const expected = computed(() => props.required.filter(c => !props.checks.some(x => x.context === c)))
</script>

<template>
  <div class="flex flex-col">
    <div v-for="c in checks" :key="c.context" class="flex items-center gap-2 py-1 text-body-medium min-w-0">
      <check-icon :state="c.state" :size="18" class="shrink-0" />
      <span class="font-500 shrink-0">{{ c.context }}</span>
      <v-chip v-if="required.includes(c.context)" size="x-small" label variant="tonal" :text="t('Required')" class="shrink-0" />
      <span class="text-medium-emphasis truncate">{{ c.description }}</span>
      <v-spacer />
      <v-btn
        v-if="c.targetUrl" :href="c.targetUrl" target="_blank" rel="noopener noreferrer" :append-icon="mdiOpenInNew" size="small" variant="text"
        :text="t('Details')" class="shrink-0"
      />
    </div>
    <div v-for="c in expected" :key="c" class="flex items-center gap-2 py-1 text-body-medium">
      <v-icon :icon="mdiCircleOutline" size="18" class="text-medium-emphasis" />
      <span class="font-500">{{ c }}</span>
      <v-chip size="x-small" label variant="tonal" :text="t('Required')" />
      <span class="text-medium-emphasis">{{ t('Expected: waiting for it to report') }}</span>
    </div>
  </div>
</template>

<i18n lang="json">
{
  "en": {
    "Details": "Details",
    "Expected: waiting for it to report": "Expected: waiting for it to report",
    "Required": "Required"
  },
  "sl": {
    "Details": "Podrobnosti",
    "Expected: waiting for it to report": "Pričakovano: čaka na poročilo",
    "Required": "Obvezno"
  }
}
</i18n>
