<script setup lang="ts">
import { mdiAccountGroupOutline, mdiCompassOutline, mdiPlus, mdiSourceRepository, mdiThemeLightDark, mdiTimerOutline } from '@mdi/js'

const site = useSite()
const user = useUser()
// The logo is also the favicon; its URL changes with every save of the site's settings.
const logo = computed(() => `/site/logo?v=${site.value.version}`)
useHead({
  titleTemplate: title => title ? `${title} · ${site.value.name}` : site.value.name,
  link: [{ rel: 'icon', href: logo }],
})
// Who has a profile picture (UserAvatar), once per page load; refreshed when you change yours.
await useFetch('/api/users/avatars', { key: 'avatars', default: () => ({}) })
// Signed out, a plain light/dark button; signed in, the account menu has the full switch.
const theme = useTheme()
const scheme = useColorScheme()
</script>

<template>
  <v-app>
    <!-- Phones keep the logo, the stopwatch, "+" and the account menu; the rest is in that menu. -->
    <v-app-bar flat border="b" density="comfortable">
      <nuxt-link to="/" class="flex items-center gap-2 pl-3 sm:pl-4 text-on-surface no-underline min-w-0">
        <img :src="logo" alt="" width="28" height="28" class="object-contain shrink-0">
        <span class="text-title-medium truncate hidden sm:inline">{{ site.name }}</span>
      </nuxt-link>
      <v-btn to="/explore" :prepend-icon="mdiCompassOutline" variant="text" class="ml-2 hidden md:flex" text="Explore" />
      <v-spacer />
      <template v-if="user">
        <running-timer />
        <v-menu location="bottom end">
          <template #activator="{ props }">
            <v-btn v-bind="props" :icon="mdiPlus" aria-label="Create" />
          </template>
          <v-list nav slim density="compact" color="primary">
            <v-list-item to="/new" :prepend-icon="mdiSourceRepository" rounded="lg" title="New repository" />
            <v-list-item to="/orgs/new" :prepend-icon="mdiAccountGroupOutline" rounded="lg" title="New organization" />
          </v-list>
        </v-menu>
        <v-btn to="/time" :icon="mdiTimerOutline" aria-label="Time tracking" class="hidden sm:flex" />
        <user-menu />
      </template>
      <template v-else>
        <v-btn :icon="mdiThemeLightDark" aria-label="Switch light/dark" @click="scheme.set(theme.current.value.dark ? 'light' : 'dark')" />
        <v-btn to="/login" variant="text" text="Sign in" />
        <v-btn to="/register" variant="flat" color="primary" text="Register" class="mr-2 hidden sm:flex" />
      </template>
    </v-app-bar>
    <v-main>
      <nuxt-page />
    </v-main>
  </v-app>
</template>
