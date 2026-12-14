<script setup lang="ts">
import { mdiAccountGroupOutline, mdiAlertCircleOutline, mdiBellOutline, mdiCodeBraces, mdiCompassOutline, mdiDownloadOutline, mdiHomeOutline, mdiMagnify, mdiPlus, mdiSourceRepository, mdiThemeLightDark, mdiTimerOutline, mdiTransferRight } from '@mdi/js'
import { useHotkey } from 'vuetify'
import { brandColor } from '#shared/themes'
// Imported, not auto-imported: the template's v-model can't assign to an auto-import.
import { toasts } from '~/utils/toast'

const { t } = useI18n({ useScope: 'local' })
const { t: tg } = useI18n({ useScope: 'global' })

const site = useSite()
const user = useUser()
// The logo is also the favicon; its URL changes with every save of the site's settings.
const logo = computed(() => `/site/logo?v=${site.value.version}`)
const { locale, locales } = useLanguage()
useHead({
  htmlAttrs: { lang: () => locales.value.find(l => l.code === locale.value)?.language ?? locale.value },
  titleTemplate: title => title ? `${title} · ${site.value.name}` : site.value.name,
  link: [{ rel: 'icon', href: logo }, { rel: 'manifest', href: () => `/site/manifest.webmanifest?v=${site.value.version}` }],
  meta: [{ name: 'theme-color', content: () => brandColor(site.value) }],
})
// Who has a profile picture (UserAvatar), once per page load; refreshed when you change yours.
await useFetch('/api/users/avatars', { key: 'avatars', default: () => ({}) })
// Signed out, a plain light/dark button; signed in, the account menu has the full switch.
const theme = useTheme()
const scheme = useColorScheme()
// Phones and narrow tablets: the places you go most along the bottom, in reach of a thumb.
const { smAndDown } = useDisplay()
const palette = ref(false)
// ⌘K's palette loads the first time it opens, not with every page (its code and VCommandPalette's are in no page's
// first download): its hotkey is here, not on the palette.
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
  <v-app>
    <!-- Phones keep the logo, the stopwatch, "+" and the account menu; the rest is in that menu. -->
    <v-app-bar flat border="b" density="comfortable">
      <nuxt-link to="/" class="flex items-center gap-2 pl-3 sm:pl-4 text-on-surface no-underline min-w-0">
        <img :src="logo" alt="" width="28" height="28" class="object-contain shrink-0">
        <span class="text-title-medium truncate hidden sm:inline">{{ site.name }}</span>
      </nuxt-link>
      <v-btn to="/explore" :prepend-icon="mdiCompassOutline" variant="text" class="ml-2 hidden md:flex" :text="tg('Explore')" />
      <v-btn v-if="user" to="/issues" :prepend-icon="mdiAlertCircleOutline" variant="text" class="hidden md:flex" :text="tg('Issues')" />
      <v-spacer />
      <v-btn variant="tonal" class="hidden md:flex mr-2 text-medium-emphasis" :prepend-icon="mdiMagnify" @click="palette = true">
        {{ t('Go to…') }}<v-hotkey keys="cmd+k" class="ml-3" />
      </v-btn>
      <v-btn :icon="mdiMagnify" class="md:hidden" :aria-label="t('Go to a file, repository or page')" @click="palette = true" />
      <template v-if="user">
        <running-timer />
        <!-- Phones: in the bottom navigation instead (Inbox). Still here, it keeps the count fresh for both. -->
        <notifications-bell class="hidden md:flex" />
        <v-menu location="bottom end">
          <template #activator="{ props }">
            <v-btn v-bind="props" :icon="mdiPlus" :aria-label="t('Create')" />
          </template>
          <v-list nav slim density="compact" color="primary">
            <v-list-item to="/new" :prepend-icon="mdiSourceRepository" rounded="lg" :title="tg('New repository')" />
            <v-list-item to="/new?import" :prepend-icon="mdiDownloadOutline" rounded="lg" :title="tg('Import repository')" />
            <v-list-item to="/new/migrate" :prepend-icon="mdiTransferRight" rounded="lg" :title="t('Migrate repositories')" />
            <v-list-item to="/orgs/new" :prepend-icon="mdiAccountGroupOutline" rounded="lg" :title="tg('New organization')" />
            <v-list-item to="/snippets/new" :prepend-icon="mdiCodeBraces" rounded="lg" :title="tg('New snippet')" />
          </v-list>
        </v-menu>
        <v-btn to="/time" :icon="mdiTimerOutline" :aria-label="tg('Time tracking')" class="hidden sm:flex" />
        <user-menu />
      </template>
      <template v-else>
        <language-menu icon-only />
        <v-btn :icon="mdiThemeLightDark" :aria-label="t('Switch light/dark')" @click="scheme.set(theme.current.value.dark ? 'light' : 'dark')" />
        <v-btn to="/login" variant="text" :text="tg('Sign in')" />
        <v-btn to="/register" variant="flat" color="primary" :text="t('Register')" class="mr-2 hidden sm:flex" />
      </template>
    </v-app-bar>
    <v-main>
      <nuxt-page />
    </v-main>
    <lazy-command-palette v-if="paletteLoaded" v-model="palette" />
    <v-bottom-navigation v-if="user" :active="smAndDown" grow color="primary">
      <v-btn to="/" :prepend-icon="mdiHomeOutline" stacked :text="tg('Home')" />
      <v-btn to="/explore" :prepend-icon="mdiCompassOutline" stacked :text="tg('Explore')" />
      <v-btn to="/issues" :prepend-icon="mdiAlertCircleOutline" stacked :text="tg('Issues')" />
      <v-btn to="/notifications" stacked :text="t('Inbox')" :aria-label="unread ? t('Inbox, {n} unread', { n: unread }) : t('Inbox')">
        <template #prepend>
          <v-badge :model-value="unread > 0" dot color="primary">
            <v-icon :icon="mdiBellOutline" />
          </v-badge>
        </template>
      </v-btn>
      <v-btn to="/time" :prepend-icon="mdiTimerOutline" stacked :text="tg('Time')" />
    </v-bottom-navigation>
    <!-- toast() (app/utils/toast.ts): up to four stacked behind each other, spread out and paused on hover. -->
    <v-snackbar-queue v-model="toasts" location="bottom end" total-visible="4" display-strategy="overflow" collapsed closable timer="bottom" />
  </v-app>
</template>

<i18n lang="json">
{
  "en": {
    "Create": "Create",
    "Go to a file, repository or page": "Go to a file, repository or page",
    "Go to…": "Go to…",
    "Inbox": "Inbox",
    "Inbox, {n} unread": "Inbox, {n} unread",
    "Migrate repositories": "Migrate repositories",
    "Register": "Register",
    "Switch light/dark": "Switch light/dark"
  },
  "sl": {
    "Create": "Ustvari",
    "Go to a file, repository or page": "Pojdi na datoteko, repozitorij ali stran",
    "Go to…": "Pojdi na …",
    "Inbox": "Prejeto",
    "Inbox, {n} unread": "Prejeto, neprebranih: {n}",
    "Migrate repositories": "Preseli repozitorije",
    "Register": "Registracija",
    "Switch light/dark": "Preklopi svetlo/temno"
  }
}
</i18n>
