<script setup lang="ts">
import type { SchemeChoice } from '~/composables/useColorScheme'
import { mdiThemeLightDark, mdiWeatherNight, mdiWhiteBalanceSunny } from '@mdi/js'

// From TIM: light, automatic (as the device is set) or dark, as three icons.
const { choice, set } = useColorScheme()
const OPTIONS = [
  { value: 'light' as const, icon: mdiWhiteBalanceSunny, label: t('Light') },
  { value: 'system' as const, icon: mdiThemeLightDark, label: t('Automatic, as the device') },
  { value: 'dark' as const, icon: mdiWeatherNight, label: t('Dark') },
]
</script>

<template>
  <app-btn-toggle
    :model-value="choice" mandatory density="compact" variant="outlined" divided class="rounded-lg" color="primary" :aria-label="t('Appearance')"
    @update:model-value="(v: SchemeChoice) => set(v)"
  >
    <app-btn v-for="o in OPTIONS" :key="o.value" v-tooltip="o.label" :value="o.value" :aria-label="o.label" width="44" min-width="0">
      <app-icon :icon="o.icon" size="18" />
    </app-btn>
  </app-btn-toggle>
</template>
