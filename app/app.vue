<script setup lang="ts">
import { mdiAccountGroupOutline, mdiAlertCircleOutline, mdiBellOutline, mdiCodeBraces, mdiCompassOutline, mdiDownloadOutline, mdiHomeOutline, mdiMagnify, mdiPlus, mdiSourceRepository, mdiThemeLightDark, mdiTimerOutline, mdiTransferRight } from '@mdi/js'
import { useHotkey } from '@vuetify/v0'
import { brandColor } from '#shared/themes'

const site = useSite()
const user = useUser()
// The logo is also the favicon; its URL changes with every save of the site's settings.
const logo = computed(() => `/site/logo?v=${site.value.version}`)
useHead({
  titleTemplate: title => title ? `${title} · ${site.value.name}` : site.value.name,
  link: [{ rel: 'icon', href: logo }, { rel: 'manifest', href: () => `/site/manifest.webmanifest?v=${site.value.version}` }],
  meta: [
    { name: 'theme-color', content: () => brandColor(site.value) },
    // A repository's page puts its own description over this one ([owner]/[repo].vue).
    { name: 'description', content: () => t('{name}, a self-hosted git forge: code, issues, pull requests and CI', { name: site.value.name }) },
  ],
})
// Who has a profile picture (UserAvatar), once per page load; refreshed when you change yours.
await useFetch('/api/users/avatars', { key: 'avatars', default: () => ({}) })
// Signed out, a plain light/dark button; signed in, the account menu has the full switch.
const theme = useNuxtApp().$theme
const scheme = useColorScheme()
const palette = ref(false)
// ⌘K's palette loads the first time it opens, not with every page (its code is in no page's first download): its
// hotkey is here, not on the palette.
const paletteLoaded = ref(false)
watch(palette, open => paletteLoaded.value ||= open)
// Its code once the page is idle, so the first ⌘K opens at once: on a slow line the first letter typed after it was lost.
onNuxtReady(() => import('~/components/CommandPalette.vue'))
useHotkey('cmd+k', () => palette.value = !palette.value)
// Unread notifications: the bell's badge, and the bottom navigation's Inbox on phones. The bell keeps it fresh.
const { data: notificationCount } = await useFetch('/api/notifications/count', { key: 'notifications-count', default: () => ({ unread: 0 }) })
const unread = computed(() => notificationCount.value.unread)
</script>

<template>
  <div class="app" :class="{ 'app--nav': user }">
    <!-- Phones keep the logo, the stopwatch, "+" and the account menu; the rest is in that menu. -->
    <header class="app-bar">
      <nuxt-link to="/" class="flex items-center gap-2 pl-3 sm:pl-4 text-on-surface no-underline min-w-0" :aria-label="site.name">
        <img :src="logo" alt="" width="28" height="28" class="object-contain shrink-0">
        <span class="text-title-medium truncate hidden sm:inline">{{ site.name }}</span>
      </nuxt-link>
      <app-btn to="/explore" :prepend-icon="mdiCompassOutline" variant="text" class="ml-2 hidden md:flex" :text="t('Explore')" />
      <app-btn v-if="user" to="/issues" :prepend-icon="mdiAlertCircleOutline" variant="text" class="hidden md:flex" :text="t('Issues')" />
      <div class="flex-grow-1" />
      <app-btn variant="tonal" class="hidden md:flex mr-2 text-medium-emphasis" :prepend-icon="mdiMagnify" @click="palette = true">
        {{ t('Go to…') }}<app-hotkey keys="cmd+k" class="ml-3" />
      </app-btn>
      <app-btn :icon="mdiMagnify" variant="text" class="md:hidden" :aria-label="t('Go to a file, repository or page')" @click="palette = true" />
      <template v-if="user">
        <running-timer />
        <!-- Phones: in the bottom navigation instead (Inbox). Still here, it keeps the count fresh for both. -->
        <notifications-bell class="hidden md:flex" />
        <app-menu location="bottom end">
          <template #activator="{ props }">
            <app-btn v-bind="props" :icon="mdiPlus" variant="text" :aria-label="t('Create')" />
          </template>
          <app-list nav slim density="compact" color="primary">
            <app-list-item to="/new" :prepend-icon="mdiSourceRepository" rounded="lg" :title="t('New repository')" />
            <app-list-item to="/new?import" :prepend-icon="mdiDownloadOutline" rounded="lg" :title="t('Import repository')" />
            <app-list-item to="/new/migrate" :prepend-icon="mdiTransferRight" rounded="lg" :title="t('Migrate repositories')" />
            <app-list-item to="/orgs/new" :prepend-icon="mdiAccountGroupOutline" rounded="lg" :title="t('New organization')" />
            <app-list-item to="/snippets/new" :prepend-icon="mdiCodeBraces" rounded="lg" :title="t('New snippet')" />
          </app-list>
        </app-menu>
        <app-btn to="/time" :icon="mdiTimerOutline" variant="text" :aria-label="t('Time tracking')" class="hidden sm:flex" />
        <user-menu />
      </template>
      <template v-else>
        <language-menu icon-only />
        <app-btn :icon="mdiThemeLightDark" variant="text" :aria-label="t('Switch light/dark')" @click="scheme.set(theme.isDark.value ? 'light' : 'dark')" />
        <app-btn to="/login" variant="text" :text="t('Sign in')" />
        <app-btn to="/register" variant="flat" color="primary" :text="t('Register')" class="mr-2 hidden sm:flex" />
      </template>
    </header>
    <main class="app-main">
      <nuxt-page />
    </main>
    <lazy-command-palette v-if="paletteLoaded" v-model="palette" />
    <!-- Phones and narrow tablets: the places you go most along the bottom, in reach of a thumb. -->
    <nav v-if="user" class="bottom-nav">
      <app-btn to="/" :prepend-icon="mdiHomeOutline" variant="text" stacked :text="t('Home')" />
      <app-btn to="/explore" :prepend-icon="mdiCompassOutline" variant="text" stacked :text="t('Explore')" />
      <app-btn to="/issues" :prepend-icon="mdiAlertCircleOutline" variant="text" stacked :text="t('Issues')" />
      <app-btn to="/notifications" variant="text" stacked :text="t('Inbox')" :aria-label="unread ? t('Inbox, {n} unread', { n: unread }) : t('Inbox')">
        <template #prepend>
          <app-badge :model-value="unread > 0" dot color="primary">
            <app-icon :icon="mdiBellOutline" />
          </app-badge>
        </template>
      </app-btn>
      <app-btn to="/time" :prepend-icon="mdiTimerOutline" variant="text" stacked :text="t('Time')" />
    </nav>
    <!-- toast() (app/utils/toast.ts): up to four stacked behind each other, spread out and paused on hover. -->
    <app-toasts />
  </div>
</template>

<style>
/* Vuetify's layout: a bar along the top, the page under it, and on phones the navigation along the bottom. */
.app {
  --layout-top: 56px;
  --layout-bottom: 0px;
  display: flex;
  flex-direction: column;
  min-height: 100dvh;
}
@media (max-width: 839.98px) {
  .app--nav {
    --layout-bottom: 56px;
  }
}
.app-bar {
  position: fixed;
  inset: 0 0 auto;
  z-index: 1004;
  display: flex;
  align-items: center;
  height: var(--layout-top);
  overflow: hidden;
  background: rgb(var(--v-theme-surface));
  color: color-mix(in srgb, rgb(var(--v-theme-on-surface)) calc(var(--v-high-emphasis-opacity) * 100%), transparent);
}
/* Layered, as Vuetify's was: a margin utility on the last button (the account menu's sm:mr-2) wins. */
@layer components {
  .app-bar > .btn:last-child {
    margin-inline-end: 4px;
  }
}
.app-main {
  flex: 1 0 auto;
  max-width: 100%;
  padding-top: var(--layout-top);
  padding-bottom: var(--layout-bottom);
}

/* The phone's bottom navigation as Material 3's navigation bar: the current place in the primary colour, marked by a
   pill behind its icon. */
.bottom-nav {
  position: fixed;
  inset: auto 0 0;
  z-index: 1004;
  display: flex;
  justify-content: center;
  height: 56px;
  overflow: hidden;
  font-size: 0.6875rem;
  background: rgb(var(--v-theme-surface));
  color: color-mix(in srgb, rgb(var(--v-theme-on-surface)) calc(var(--v-high-emphasis-opacity) * 100%), transparent);
  box-shadow:
    0 1px 2px 0 rgba(var(--v-shadow-color), 0.3),
    0 2px 6px 2px rgba(var(--v-shadow-color), 0.15);
}
@media (min-width: 840px) {
  .bottom-nav {
    display: none;
  }
}
.bottom-nav > .btn {
  flex: 1 0 0;
  height: 100%;
  max-width: 168px;
  min-width: 80px;
  border-radius: 0;
  font-size: inherit;
}
.bottom-nav > .btn .btn__prepend {
  padding: 4px 20px;
  border-radius: 16px;
  transition: background-color 0.2s;
}
.bottom-nav > .router-link-active {
  color: rgb(var(--v-theme-primary));
}
.bottom-nav > .router-link-active::before {
  opacity: 0;
}
.bottom-nav > .router-link-active .btn__prepend {
  background: rgb(var(--v-theme-secondary-container));
  color: rgb(var(--v-theme-on-secondary-container));
}
</style>
