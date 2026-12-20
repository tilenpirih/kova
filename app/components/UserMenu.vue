<script setup lang="ts">
import { mdiAccountCircleOutline, mdiAccountGroupOutline, mdiAlertCircleOutline, mdiCodeBraces, mdiCogOutline, mdiCompassOutline, mdiLogout, mdiShieldCrownOutline, mdiTimerOutline } from '@mdi/js'

// The account menu, as TIM's: who you are, where to go (the current page in the primary colour), appearance.
const user = useUser()
const route = useRoute()
const exploreTab = computed(() => route.path === '/explore' ? String(route.query.tab ?? 'repos') : undefined)
async function logout() {
  await $fetch('/api/auth/logout', { method: 'POST' })
  reloadNuxtApp({ path: '/' })
}
</script>

<template>
  <app-menu v-if="user" location="bottom end" :offset="6">
    <template #activator="{ props }">
      <app-btn v-bind="props" icon variant="text" class="mr-1 sm:mr-2" :aria-label="t('Account menu: {name}', { name: user.name })">
        <user-avatar :name="user.name" :size="34" :tooltip="false" />
      </app-btn>
    </template>
    <app-card min-width="280" rounded="xl">
      <div class="flex items-center gap-3 px-4 pt-4 pb-3">
        <user-avatar :name="user.name" :size="44" :tooltip="false" />
        <div class="min-w-0">
          <div class="text-title-small truncate">
            {{ user.fullName || user.name }}
          </div>
          <div class="text-body-small text-medium-emphasis truncate">
            @{{ user.name }} · {{ user.email }}
          </div>
        </div>
      </div>
      <hr class="divider">
      <app-list role="group" nav slim density="compact" color="primary">
        <app-list-item :to="`/${user.name}`" exact :prepend-icon="mdiAccountCircleOutline" rounded="lg" :title="t('Your profile')" />
        <app-list-item to="/issues" :prepend-icon="mdiAlertCircleOutline" rounded="lg" :title="t('Your issues')" />
        <app-list-item to="/snippets" :prepend-icon="mdiCodeBraces" rounded="lg" :title="t('Your snippets')" />
        <!-- Both are /explore (the router ignores the query): the tab says which one is current. -->
        <app-list-item to="/explore?tab=orgs" :active="exploreTab === 'orgs'" :prepend-icon="mdiAccountGroupOutline" rounded="lg" :title="t('Organizations')" />
        <app-list-item to="/explore" :active="!!exploreTab && exploreTab !== 'orgs'" :prepend-icon="mdiCompassOutline" rounded="lg" :title="t('Explore')" />
        <app-list-item to="/time" :prepend-icon="mdiTimerOutline" rounded="lg" :title="t('Time tracking')" />
        <app-list-item to="/settings" :prepend-icon="mdiCogOutline" rounded="lg" :title="t('Settings')" />
        <app-list-item v-if="user.isAdmin" to="/admin" :prepend-icon="mdiShieldCrownOutline" rounded="lg" :title="t('Site administration')" />
      </app-list>
      <hr class="divider">
      <div class="flex items-center justify-between gap-3 px-4 py-2" @click.stop>
        <span class="text-body-medium">{{ t('Appearance') }}</span>
        <theme-switch />
      </div>
      <div class="flex items-center justify-between gap-3 px-4 pb-2" @click.stop>
        <span class="text-body-medium">{{ t('Language') }}</span>
        <language-menu />
      </div>
      <hr class="divider">
      <app-list nav slim density="compact">
        <app-list-item :prepend-icon="mdiLogout" rounded="lg" :title="t('Sign out')" base-color="error" @click="logout" />
      </app-list>
    </app-card>
  </app-menu>
</template>
