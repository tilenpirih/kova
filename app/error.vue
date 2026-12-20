<script setup lang="ts">
import type { NuxtError } from '#app'
import { mdiAlertCircleOutline, mdiArrowLeft, mdiHomeOutline, mdiLockOutline, mdiLoginVariant } from '@mdi/js'

// Errors in the app's own look: not found (which is also what a private repository looks like to someone who can't
// see it, so signing in is offered), not allowed, and anything else.
const props = defineProps<{ error: NuxtError }>()

const user = useUser()
const site = useSite()
const notFound = computed(() => props.error.statusCode === 404)
const forbidden = computed(() => props.error.statusCode === 403)
const headline = computed(() => notFound.value ? t('Page not found') : forbidden.value ? t('Not allowed') : (props.error.statusCode ?? 500) >= 500 ? t('Server error') : t('This page can\'t be shown'))
// The reason once: a refusal's own words; anything else with its code.
const text = computed(() => {
  const { statusCode, statusMessage, message } = props.error
  if (notFound.value)
    return user.value ? t('It doesn\'t exist, or it\'s private and you\'re not in it.') : t('It doesn\'t exist, or it\'s private: signed in, you may see it.')
  if (forbidden.value)
    return message || statusMessage || t('You can\'t open this.')
  return `${message || statusMessage} (${statusCode})`
})
useHead({ title: () => `${headline.value} · ${site.value?.name ?? 'Kova'}` })
const route = useRoute()
const router = useRouter()
const back = () => clearError().then(() => router.back())
</script>

<template>
  <main class="flex items-center justify-center min-h-dvh">
    <app-empty-state
      class="w-full"
      :icon="(notFound && !user) || forbidden ? mdiLockOutline : mdiAlertCircleOutline" :headline="headline" :text="text"
    >
      <template #actions>
        <div class="flex flex-wrap justify-center gap-2">
          <app-btn :prepend-icon="mdiArrowLeft" variant="text" :text="t('Back')" @click="back" />
          <app-btn :prepend-icon="mdiHomeOutline" variant="tonal" :text="`${site?.name ?? 'Home'}`" @click="clearError({ redirect: '/' })" />
          <app-btn
            v-if="!user && notFound" :prepend-icon="mdiLoginVariant" color="primary" :text="t('Sign in')"
            @click="clearError({ redirect: `/login?next=${encodeURIComponent(route.fullPath)}` })"
          />
        </div>
      </template>
    </app-empty-state>
  </main>
</template>
