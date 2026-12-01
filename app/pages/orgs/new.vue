<script setup lang="ts">
definePageMeta({ middleware: 'auth' })
// ?parent=acme: a subgroup in it.
const route = useRoute()
const parent = route.query.parent ? String(route.query.parent) : undefined
useHead({ title: parent ? 'New subgroup' : 'New organization' })

const form = reactive({ name: '', fullName: '', description: '', parent })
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
      {{ parent ? 'New subgroup' : 'New organization' }}
    </h1>
    <p v-if="parent" class="text-body-medium text-medium-emphasis mb-4">
      A group inside <nuxt-link :to="`/${parent}`" class="text-primary">{{ parent }}</nuxt-link> for some of its repositories, with members of
      its own. Everyone in {{ parent }} has their role here too.
    </p>
    <p v-else class="text-body-medium text-medium-emphasis mb-4">
      A team's or company's repositories in one place, with members who can work on all of them.
    </p>
    <v-form class="flex flex-col gap-3" @submit.prevent="submit">
      <v-alert v-if="error" type="error" variant="tonal" density="compact" :text="error" />
      <v-text-field v-model="form.name" label="Name" :prefix="parent ? `${parent}/` : undefined" hint="In URLs: letters, digits, - _ and ." autofocus />
      <v-text-field v-model="form.fullName" label="Display name (optional)" />
      <v-text-field v-model="form.description" label="Description (optional)" />
      <v-btn type="submit" color="primary" size="large" class="self-start" :loading="busy" :text="parent ? 'Create subgroup' : 'Create organization'" />
    </v-form>
  </div>
</template>
