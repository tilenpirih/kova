<script setup lang="ts">
import { mdiCheck, mdiTranslate } from '@mdi/js'

// The language the pages are in (composables/language.ts): in the account menu, and in the bar when signed out.
defineProps<{ iconOnly?: boolean }>()

const { t } = useI18n({ useScope: 'local' })

const { locale, locales, set } = useLanguage()
const current = computed(() => locales.value.find(l => l.code === locale.value))
</script>

<template>
  <v-menu location="bottom end">
    <template #activator="{ props }">
      <v-btn v-if="iconOnly" v-bind="props" :icon="mdiTranslate" :aria-label="t('Language: {name}', { name: current?.name ?? locale })" />
      <v-btn v-else v-bind="props" variant="text" size="small" :prepend-icon="mdiTranslate" :aria-label="t('Language: {name}', { name: current?.name ?? locale })" :text="current?.name ?? locale" />
    </template>
    <v-list nav slim density="compact" color="primary">
      <v-list-item v-for="l in locales" :key="l.code" :active="l.code === locale" :lang="l.code" rounded="lg" :title="l.name" @click="set(l.code)">
        <template #append>
          <v-icon v-if="l.code === locale" :icon="mdiCheck" size="18" />
        </template>
      </v-list-item>
    </v-list>
  </v-menu>
</template>

<i18n lang="json">
{
  "en": {
    "Language: {name}": "Language: {name}"
  },
  "sl": {
    "Language: {name}": "Jezik: {name}"
  }
}
</i18n>
