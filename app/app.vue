<script setup lang="ts">
import { mdiAccountGroupOutline, mdiAccountOutline, mdiCogOutline, mdiLogout, mdiPlus, mdiShieldCrownOutline, mdiSourceRepository, mdiThemeLightDark, mdiTimerOutline } from '@mdi/js'

const site = useSite()
const user = useUser()
// The logo is also the favicon; its URL changes with every save of the site's settings.
const logo = computed(() => `/site/logo?v=${site.value.version}`)
useHead({
  titleTemplate: title => title ? `${title} · ${site.value.name}` : site.value.name,
  link: [{ rel: 'icon', href: logo }],
})
// The cookie that keeps the choice is vuetify-nuxt-module's (ssrClientHints in nuxt.config.ts).
const theme = useTheme()

async function logout() {
  await $fetch('/api/auth/logout', { method: 'POST' })
  reloadNuxtApp({ path: '/' })
}
</script>

<template>
  <v-app>
    <v-app-bar flat border="b" density="comfortable">
      <nuxt-link to="/" class="flex items-center gap-2 pl-4 text-on-surface no-underline">
        <img :src="logo" alt="" width="28" height="28" class="object-contain">
        <span class="text-title-medium">{{ site.name }}</span>
      </nuxt-link>
      <v-spacer />
      <template v-if="user">
        <running-timer />
        <v-menu>
          <template #activator="{ props }">
            <v-btn v-bind="props" :icon="mdiPlus" aria-label="Create" />
          </template>
          <v-list density="compact">
            <v-list-item to="/new" :prepend-icon="mdiSourceRepository" title="New repository" />
            <v-list-item to="/orgs/new" :prepend-icon="mdiAccountGroupOutline" title="New organization" />
          </v-list>
        </v-menu>
        <v-btn to="/time" :icon="mdiTimerOutline" aria-label="Time tracking" />
      </template>
      <v-btn :icon="mdiThemeLightDark" aria-label="Switch light/dark" @click="theme.toggle()" />
      <v-menu v-if="user">
        <template #activator="{ props }">
          <v-btn v-bind="props" icon class="mr-2" :aria-label="`Account: ${user.name}`">
            <v-avatar color="primary" size="32" class="text-label-large">
              {{ user.name[0]!.toUpperCase() }}
            </v-avatar>
          </v-btn>
        </template>
        <v-list density="compact" min-width="220">
          <v-list-item :title="user.name" :subtitle="user.email" />
          <v-divider />
          <v-list-item :to="`/${user.name}`" :prepend-icon="mdiAccountOutline" title="Your profile" />
          <v-list-item to="/settings" :prepend-icon="mdiCogOutline" title="Settings" />
          <v-list-item v-if="user.isAdmin" to="/admin" :prepend-icon="mdiShieldCrownOutline" title="Site administration" />
          <v-divider />
          <v-list-item :prepend-icon="mdiLogout" title="Sign out" @click="logout" />
        </v-list>
      </v-menu>
      <template v-else>
        <v-btn to="/login" variant="text" text="Sign in" />
        <v-btn to="/register" variant="flat" color="primary" text="Register" class="mr-2" />
      </template>
    </v-app-bar>
    <v-main>
      <nuxt-page />
    </v-main>
  </v-app>
</template>
