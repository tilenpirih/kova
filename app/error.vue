<script setup lang="ts">
import type { NuxtError } from '#app'
import { mdiAlertCircleOutline, mdiArrowLeft, mdiHomeOutline, mdiLockOutline, mdiLoginVariant } from '@mdi/js'

// Errors in the app's own look: not found (which is also what a private repository looks like to someone who can't
// see it, so signing in is offered), not allowed, and anything else.
const props = defineProps<{ error: NuxtError }>()
const { t } = useI18n({ useScope: 'local' })
const { t: tg } = useI18n({ useScope: 'global' })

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
  <v-app>
    <v-main class="flex items-center justify-center min-h-dvh">
      <v-empty-state
        class="w-full"
        :icon="(notFound && !user) || forbidden ? mdiLockOutline : mdiAlertCircleOutline" :headline="headline" :text="text"
      >
        <template #actions>
          <div class="flex flex-wrap justify-center gap-2">
            <v-btn :prepend-icon="mdiArrowLeft" variant="text" :text="t('Back')" @click="back" />
            <v-btn :prepend-icon="mdiHomeOutline" variant="tonal" :text="`${site?.name ?? 'Home'}`" @click="clearError({ redirect: '/' })" />
            <v-btn
              v-if="!user && notFound" :prepend-icon="mdiLoginVariant" color="primary" :text="tg('Sign in')"
              @click="clearError({ redirect: `/login?next=${encodeURIComponent(route.fullPath)}` })"
            />
          </div>
        </template>
      </v-empty-state>
    </v-main>
  </v-app>
</template>

<i18n lang="json">
{
  "en": {
    "Back": "Back",
    "It doesn't exist, or it's private and you're not in it.": "It doesn't exist, or it's private and you're not in it.",
    "It doesn't exist, or it's private: signed in, you may see it.": "It doesn't exist, or it's private: signed in, you may see it.",
    "Not allowed": "Not allowed",
    "Page not found": "Page not found",
    "Server error": "Server error",
    "This page can't be shown": "This page can't be shown",
    "You can't open this.": "You can't open this."
  },
  "sl": {
    "Back": "Nazaj",
    "It doesn't exist, or it's private and you're not in it.": "Ne obstaja ali pa je zasebno in niste med člani.",
    "It doesn't exist, or it's private: signed in, you may see it.": "Ne obstaja ali pa je zasebno: ko se prijavite, ga morda vidite.",
    "Not allowed": "Ni dovoljeno",
    "Page not found": "Strani ni mogoče najti",
    "Server error": "Napaka strežnika",
    "This page can't be shown": "Te strani ni mogoče prikazati",
    "You can't open this.": "Tega ne morete odpreti."
  }
}
</i18n>
