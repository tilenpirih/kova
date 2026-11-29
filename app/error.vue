<script setup lang="ts">
import type { NuxtError } from '#app'
import { mdiAlertCircleOutline, mdiArrowLeft, mdiHomeOutline, mdiLockOutline, mdiLoginVariant } from '@mdi/js'

// Errors in the app's own look: not found (which is also what a private repository looks like to someone who can't
// see it, so signing in is offered), and anything else.
const props = defineProps<{ error: NuxtError }>()
const user = useUser()
const site = useSite()
const notFound = computed(() => props.error.statusCode === 404)
useHead({ title: () => `${notFound.value ? 'Not found' : 'Something went wrong'} · ${site.value?.name ?? 'Git'}` })
const route = useRoute()
const router = useRouter()
const back = () => clearError().then(() => router.back())
</script>

<template>
  <v-app>
    <v-main class="flex items-center justify-center min-h-dvh">
      <v-empty-state
        class="w-full"
        :icon="notFound && !user ? mdiLockOutline : mdiAlertCircleOutline" :headline="notFound ? 'Not here' : 'Something went wrong'"
        :title="error.statusMessage && error.statusMessage !== 'Page Not Found' ? error.statusMessage : undefined"
        :text="notFound ? (user ? 'It doesn\'t exist, or it\'s private and you\'re not in it.' : 'It doesn\'t exist, or it\'s private: signed in, you may see it.') : `${error.statusCode}: ${error.message}`"
      >
        <template #actions>
          <div class="flex flex-wrap justify-center gap-2">
            <v-btn :prepend-icon="mdiArrowLeft" variant="text" text="Back" @click="back" />
            <v-btn :prepend-icon="mdiHomeOutline" variant="tonal" :text="`${site?.name ?? 'Home'}`" @click="clearError({ redirect: '/' })" />
            <v-btn
              v-if="!user && notFound" :prepend-icon="mdiLoginVariant" color="primary" text="Sign in"
              @click="clearError({ redirect: `/login?next=${encodeURIComponent(route.fullPath)}` })"
            />
          </div>
        </template>
      </v-empty-state>
    </v-main>
  </v-app>
</template>
