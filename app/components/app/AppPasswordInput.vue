<script setup lang="ts">
import { mdiEye, mdiEyeOff } from '@mdi/js'

// Vuetify's VPasswordInput: a text field whose eye button shows the password. Masked again as its form is sent, so the
// browser's password manager sees a password field.
const model = defineModel<string | null>()
const masked = ref(true)
const field = ref<{ input?: HTMLInputElement }>()
onMounted(() => useEventListener(field.value?.input?.form, 'submit', () => masked.value = true))
</script>

<template>
  <app-text-field ref="field" v-model="model" :type="masked ? 'password' : 'text'" class="password-input">
    <template #append-inner>
      <button type="button" class="password-input__toggle" :aria-label="t('Show password')" :aria-pressed="!masked" @click="masked = !masked">
        <app-icon :icon="masked ? mdiEye : mdiEyeOff" />
      </button>
    </template>
  </app-text-field>
</template>

<style>
@layer components {
  .password-input__toggle {
    display: flex;
    padding: 0;
    border: 0;
    border-radius: 50%;
    background: none;
    color: inherit;
    cursor: pointer;
  }
  /* As the field's own icons (AppField). */
  .password-input__toggle > .icon {
    font-size: 24px;
    opacity: var(--v-medium-emphasis-opacity);
  }
  .password-input__toggle:focus-visible {
    outline: 2px solid currentColor;
    outline-offset: 2px;
  }
}
</style>
