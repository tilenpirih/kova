<script setup lang="ts">
// The one dialog behind confirmed() and withPassword() (app/utils/confirm.ts), in app.vue. Escape or a click outside is
// a no.
const user = useUser()
const open = computed({ get: () => !!question.value, set: value => !value && question.value?.answer(false) })
// What it asked stays readable while it fades out.
const shown = shallowRef(question.value)
const password = ref('')
const error = ref('')
const busy = ref(false)
watch(question, now => {
  if (now) {
    shown.value = now
    password.value = ''
    error.value = ''
  }
})
async function yes() {
  const asked = question.value
  if (!asked || busy.value)
    return
  busy.value = true
  try {
    await asked.password?.(password.value)
    asked.answer(true)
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
  <v-dialog v-model="open" max-width="440" role="alertdialog">
    <v-form v-if="shown" @submit.prevent="yes">
      <v-card :title="shown.title">
        <v-card-text v-if="shown.text || shown.password" class="flex flex-col gap-4">
          <span v-if="shown.text">{{ shown.text }}</span>
          <template v-if="shown.password">
            <!-- For password managers: which account this is. -->
            <input :value="user?.name" autocomplete="username" hidden>
            <v-password-input v-model="password" :label="t('Password')" :error-messages="error" autocomplete="current-password" autofocus @update:model-value="error = ''" />
          </template>
        </v-card-text>
        <template #actions>
          <v-spacer />
          <v-btn :text="t('Cancel')" @click="question?.answer(false)" />
          <v-btn type="submit" :color="shown.color ?? 'error'" variant="flat" :autofocus="!shown.password" :loading="busy" :disabled="!!shown.password && !password" :text="shown.action" />
        </template>
      </v-card>
    </v-form>
  </v-dialog>
</template>
