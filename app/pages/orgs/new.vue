<script setup lang="ts">
definePageMeta({ middleware: 'auth' })
// ?parent=acme: a subgroup in it.
const route = useRoute()
const parent = route.query.parent ? String(route.query.parent) : undefined
useHead({ title: parent ? t('New subgroup') : t('New organization') })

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
  <div class="page-narrow py-6">
    <h1 class="text-headline-small mb-1">
      {{ parent ? t('New subgroup') : t('New organization') }}
    </h1>

    <i18n-t v-if="parent" keypath="A group inside {link} for some of its repositories, with members of its own. Everyone in {parent} has their role here too." tag="p" class="text-body-medium text-medium-emphasis mb-4">
      <template #link>
        <nuxt-link :to="`/${parent}`" class="text-primary">{{ parent }}</nuxt-link>
      </template>
      <template #parent>
        {{ parent }}
      </template>
    </i18n-t>
    <p v-else class="text-body-medium text-medium-emphasis mb-4">
      {{ t('A team\'s or company\'s repositories in one place, with members who can work on all of them.') }}
    </p>
    <form novalidate class="flex flex-col gap-3" @submit.prevent="submit">
      <app-alert v-if="error" type="error" variant="tonal" density="compact" :text="error" />
      <app-text-field v-model="form.name" :label="t('Name')" :prefix="parent ? `${parent}/` : undefined" :hint="t('In URLs: letters, digits, - _ and .')" autofocus />
      <app-text-field v-model="form.fullName" :label="t('Display name (optional)')" />
      <app-text-field v-model="form.description" :label="t('Description (optional)')" />
      <app-btn type="submit" color="primary" size="large" class="self-start" :loading="busy" :text="parent ? t('Create subgroup') : t('Create organization')" />
    </form>
  </div>
</template>
