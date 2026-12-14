<script setup lang="ts">
const { t } = useI18n({ useScope: 'local' })
const { t: tg } = useI18n({ useScope: 'global' })

useHead({ title: t('Create an account') })
const site = useSite()
const form = reactive({ name: '', email: '', password: '' })
const error = ref('')
const busy = ref(false)

async function submit() {
  busy.value = true
  error.value = ''
  try {
    await $fetch('/api/auth/register', { method: 'POST', body: form })
    reloadNuxtApp({ path: '/' })
  }
  catch (e) {
    error.value = errorMessage(e)
  }
  finally {
    busy.value = false
  }
}
</script>

<template>
  <div class="page-container py-12 flex justify-center">
    <v-card variant="outlined" class="w-full max-w-100 border-outline-variant" :title="t('Join {name}', { name: site.name })">
      <v-form class="flex flex-col gap-3 px-4 pb-4" @submit.prevent="submit">
        <v-alert
          v-if="site.registration === 'closed'" type="info" variant="tonal" density="compact"
          :text="t('Registration is closed. Ask an admin for an account.')"
        />
        <v-alert v-if="error" type="error" variant="tonal" density="compact" :text="error" />
        <v-text-field v-model="form.name" :label="tg('Username')" :hint="t('Your name in URLs: letters, digits, - _ and .')" autocomplete="username" autofocus />
        <v-text-field v-model="form.email" :label="tg('Email')" type="email" autocomplete="email" />
        <v-password-input v-model="form.password" :label="tg('Password')" :hint="tg('At least 8 characters')" autocomplete="new-password" />
        <v-btn type="submit" color="primary" size="large" :loading="busy" :text="t('Create account')" />
        <oauth-buttons v-if="site.registration === 'open'" />
        <p class="text-body-medium text-center">
          {{ t('Have an account?') }} <nuxt-link to="/login" class="text-primary">
            {{ tg('Sign in') }}
          </nuxt-link>
        </p>
      </v-form>
    </v-card>
  </div>
</template>

<i18n lang="json">
{
  "en": {
    "Create account": "Create account",
    "Create an account": "Create an account",
    "Have an account?": "Have an account?",
    "Join {name}": "Join {name}",
    "Registration is closed. Ask an admin for an account.": "Registration is closed. Ask an admin for an account.",
    "Your name in URLs: letters, digits, - _ and .": "Your name in URLs: letters, digits, - _ and ."
  },
  "sl": {
    "Create account": "Ustvari račun",
    "Create an account": "Ustvarite račun",
    "Have an account?": "Že imate račun?",
    "Join {name}": "Pridruži se {name}",
    "Registration is closed. Ask an admin for an account.": "Registracija je zaprta. Za račun prosite skrbnika.",
    "Your name in URLs: letters, digits, - _ and .": "Vaše ime v URL-jih: črke, števke, - _ in ."
  }
}
</i18n>
