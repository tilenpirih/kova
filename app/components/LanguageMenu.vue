<script setup lang="ts">
import { mdiCheck, mdiTranslate } from '@mdi/js'

// The language the pages are in (composables/language.ts): in the account menu, and in the bar when signed out.
defineProps<{ iconOnly?: boolean }>()

const { locale, locales, set } = useLanguage()
const current = computed(() => locales.value.find(l => l.code === locale.value))
</script>

<template>
  <app-menu location="bottom end">
    <template #activator="{ props }">
      <app-btn v-if="iconOnly" v-bind="props" variant="text" :icon="mdiTranslate" :aria-label="t('Language: {name}', { name: current?.name ?? locale })" />
      <app-btn v-else v-bind="props" variant="text" size="small" :prepend-icon="mdiTranslate" :aria-label="t('Language: {name}', { name: current?.name ?? locale })" :text="current?.name ?? locale" />
    </template>
    <app-list nav slim density="compact" color="primary">
      <app-list-item v-for="l in locales" :key="l.code" :active="l.code === locale" :lang="l.code" rounded="lg" :title="l.name" @click="set(l.code)">
        <template #append>
          <app-icon v-if="l.code === locale" :icon="mdiCheck" size="18" />
        </template>
      </app-list-item>
    </app-list>
  </app-menu>
</template>
