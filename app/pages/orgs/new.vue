<script setup lang="ts">
const { t } = useI18n({ useScope: 'local' })
const { t: tg } = useI18n({ useScope: 'global' })

definePageMeta({ middleware: 'auth' })
// ?parent=acme: a subgroup in it.
const route = useRoute()
const parent = route.query.parent ? String(route.query.parent) : undefined
useHead({ title: parent ? t('New subgroup') : tg('New organization') })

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
      {{ parent ? t('New subgroup') : tg('New organization') }}
    </h1>

    <i18n-t v-if="parent" scope="global" keypath="A group inside {link} for some of its repositories, with members of its own. Everyone in {parent} has their role here too." tag="p" class="text-body-medium text-medium-emphasis mb-4">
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
    <v-form class="flex flex-col gap-3" @submit.prevent="submit">
      <v-alert v-if="error" type="error" variant="tonal" density="compact" :text="error" />
      <v-text-field v-model="form.name" :label="tg('Name')" :prefix="parent ? `${parent}/` : undefined" :hint="t('In URLs: letters, digits, - _ and .')" autofocus />
      <v-text-field v-model="form.fullName" :label="t('Display name (optional)')" />
      <v-text-field v-model="form.description" :label="tg('Description (optional)')" />
      <v-btn type="submit" color="primary" size="large" class="self-start" :loading="busy" :text="parent ? t('Create subgroup') : t('Create organization')" />
    </v-form>
  </div>
</template>

<i18n lang="json">
{
  "en": {
    "A team's or company's repositories in one place, with members who can work on all of them.": "A team's or company's repositories in one place, with members who can work on all of them.",
    "Create organization": "Create organization",
    "Create subgroup": "Create subgroup",
    "Display name (optional)": "Display name (optional)",
    "In URLs: letters, digits, - _ and .": "In URLs: letters, digits, - _ and .",
    "New subgroup": "New subgroup"
  },
  "sl": {
    "A team's or company's repositories in one place, with members who can work on all of them.": "Repozitoriji ekipe ali podjetja na enem mestu, s člani, ki lahko delajo na vseh.",
    "Create organization": "Ustvari organizacijo",
    "Create subgroup": "Ustvari podskupino",
    "Display name (optional)": "Prikazno ime (neobvezno)",
    "In URLs: letters, digits, - _ and .": "V URL-jih: črke, števke, - _ in .",
    "New subgroup": "Nova podskupina"
  }
}
</i18n>
