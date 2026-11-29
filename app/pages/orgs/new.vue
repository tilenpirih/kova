<script setup lang="ts">
definePageMeta({ middleware: 'auth' })
useHead({ title: 'New organization' })

const form = reactive({ name: '', fullName: '', description: '' })
const error = ref('')
const busy = ref(false)

async function submit() {
  busy.value = true
  error.value = ''
  try {
    const org = await $fetch<{ name: string }>('/api/orgs', { method: 'POST', body: form })
    await navigateTo(`/${org.name}`)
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
  <div class="page-container py-8 max-w-[44rem]">
    <h1 class="text-headline-small mb-1">
      New organization
    </h1>
    <p class="text-body-medium text-medium-emphasis mb-4">
      A team's or company's repositories in one place, with members who can work on all of them.
    </p>
    <v-form class="flex flex-col gap-3" @submit.prevent="submit">
      <v-alert v-if="error" type="error" variant="tonal" density="compact" :text="error" />
      <v-text-field v-model="form.name" label="Name" hint="In URLs: letters, digits, - _ and ." autofocus />
      <v-text-field v-model="form.fullName" label="Display name (optional)" />
      <v-text-field v-model="form.description" label="Description (optional)" />
      <v-btn type="submit" color="primary" size="large" class="self-start" :loading="busy" text="Create organization" />
    </v-form>
  </div>
</template>
