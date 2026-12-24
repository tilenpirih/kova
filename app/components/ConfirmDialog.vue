<script setup lang="ts">
// The one dialog behind confirmed() (app/utils/confirm.ts), in app.vue. Escape or a click outside is a no.
const open = computed({ get: () => !!question.value, set: value => !value && question.value?.answer(false) })
// What it asked stays readable while it fades out.
const shown = shallowRef(question.value)
watch(question, now => now && (shown.value = now))
</script>

<template>
  <v-dialog v-model="open" max-width="440" role="alertdialog">
    <v-card v-if="shown" :title="shown.title" :text="shown.text">
      <template #actions>
        <v-spacer />
        <v-btn :text="t('Cancel')" @click="question?.answer(false)" />
        <v-btn :color="shown.color ?? 'error'" variant="flat" autofocus :text="shown.action" @click="question?.answer(true)" />
      </template>
    </v-card>
  </v-dialog>
</template>
