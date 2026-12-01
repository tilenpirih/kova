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
  <v-menu v-if="user" location="bottom end" :offset="6">
    <template #activator="{ props }">
      <v-btn v-bind="props" icon variant="text" class="mr-1 sm:mr-2" :aria-label="`Account menu: ${user.name}`">
        <user-avatar :name="user.name" :size="34" :tooltip="false" />
      </v-btn>
    </template>
    <v-card min-width="280" rounded="xl">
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
      <v-divider />
      <v-list role="group" nav slim density="compact" color="primary">
        <v-list-item :to="`/${user.name}`" exact :prepend-icon="mdiAccountCircleOutline" rounded="lg" title="Your profile" />
        <v-list-item to="/issues" :prepend-icon="mdiAlertCircleOutline" rounded="lg" title="Your issues" />
        <v-list-item to="/snippets" :prepend-icon="mdiCodeBraces" rounded="lg" title="Your snippets" />
        <!-- Both are /explore (the router ignores the query): the tab says which one is current. -->
        <v-list-item to="/explore?tab=orgs" :active="exploreTab === 'orgs'" :prepend-icon="mdiAccountGroupOutline" rounded="lg" title="Organizations" />
        <v-list-item to="/explore" :active="!!exploreTab && exploreTab !== 'orgs'" :prepend-icon="mdiCompassOutline" rounded="lg" title="Explore" />
        <v-list-item to="/time" :prepend-icon="mdiTimerOutline" rounded="lg" title="Time tracking" />
        <v-list-item to="/settings" :prepend-icon="mdiCogOutline" rounded="lg" title="Settings" />
        <v-list-item v-if="user.isAdmin" to="/admin" :prepend-icon="mdiShieldCrownOutline" rounded="lg" title="Site administration" />
      </v-list>
      <v-divider />
      <div class="flex items-center justify-between gap-3 px-4 py-2" @click.stop>
        <span class="text-body-medium">Appearance</span>
        <theme-switch />
      </div>
      <v-divider />
      <v-list nav slim density="compact">
        <v-list-item :prepend-icon="mdiLogout" rounded="lg" title="Sign out" base-color="error" @click="logout" />
      </v-list>
    </v-card>
  </v-menu>
</template>
