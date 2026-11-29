<script setup lang="ts">
import { mdiSourceBranch, mdiThemeLightDark } from '@mdi/js'

useHead({ titleTemplate: title => title ? `${title} · Git` : 'Git' })
// The cookie that keeps the choice is vuetify-nuxt-module's (ssrClientHints in nuxt.config.ts).
const theme = useTheme()
</script>

<template>
  <v-app>
    <v-app-bar flat border="b" density="comfortable">
      <nuxt-link to="/" class="flex items-center gap-2 pl-4 text-on-surface no-underline">
        <v-icon :icon="mdiSourceBranch" color="primary" />
        <span class="text-title-medium">Git</span>
      </nuxt-link>
      <v-spacer />
      <v-btn :icon="mdiThemeLightDark" aria-label="Switch light/dark" class="mr-2" @click="theme.toggle()" />
    </v-app-bar>
    <v-main>
      <nuxt-page />
    </v-main>
  </v-app>
</template>
