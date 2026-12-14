<script setup lang="ts">
import { mdiDeleteOutline, mdiKeyOutline, mdiPlus, mdiVariable } from '@mdi/js'

// Repo settings → CI secrets and variables: secrets.NAME (shown by name only, masked in logs) and vars.NAME in
// workflows. Adding one with a name that's there replaces it.
const props = defineProps<{ api: string }>()
const { t } = useI18n({ useScope: 'local' })
const { t: tg } = useI18n({ useScope: 'global' })

const dates = useDates()
const { data, refresh } = await useFetch<{ secrets: { name: string, updatedAt: string }[], variables: { name: string, value: string, updatedAt: string }[] }>(`${props.api}/actions/secrets`)
const form = reactive({ name: '', value: '', secret: true })
async function add() {
  try {
    await $fetch(`${props.api}/actions/secrets`, { method: 'POST', body: form })
    toast.success(form.secret ? t('Secret {name} saved', { name: form.name.toUpperCase() }) : t('Variable {name} saved', { name: form.name.toUpperCase() }))
    Object.assign(form, { name: '', value: '' })
    await refresh()
  }
  catch (e) {
    toast.error(e)
  }
}
async function remove(name: string, secret: boolean) {
  const url: string = `${props.api}/actions/secrets/${name}`
  await $fetch(url, { method: 'DELETE', query: secret ? {} : { variable: '' } }).catch(toast.error)
  await refresh()
}
</script>

<template>
  <v-card variant="outlined" class="border-outline-variant" :title="t('CI secrets and variables')" :subtitle="t('For this repository\'s workflows: secrets.NAME (hidden here and in logs) and vars.NAME.')">
    <v-list v-if="data && (data.secrets.length || data.variables.length)" class="py-0">
      <v-list-item v-for="s in data.secrets" :key="`s${s.name}`" :prepend-icon="mdiKeyOutline" :title="s.name" :subtitle="t('Secret · changed {updatedAt}', { updatedAt: dates.ago(s.updatedAt) })" class="hairline-b">
        <template #append>
          <v-btn :icon="mdiDeleteOutline" variant="text" size="small" :aria-label="tg('Remove {name}', { name: s.name })" @click="remove(s.name, true)" />
        </template>
      </v-list-item>
      <v-list-item v-for="v in data.variables" :key="`v${v.name}`" :prepend-icon="mdiVariable" :title="v.name" :subtitle="v.value" class="hairline-b">
        <template #append>
          <v-btn :icon="mdiDeleteOutline" variant="text" size="small" :aria-label="tg('Remove {name}', { name: v.name })" @click="remove(v.name, false)" />
        </template>
      </v-list-item>
    </v-list>
    <v-form class="flex flex-col gap-2 p-4" @submit.prevent="add">
      <div class="flex flex-wrap items-start gap-2">
        <v-btn-toggle v-model="form.secret" mandatory density="compact" variant="outlined" divided color="primary">
          <v-btn :value="true" :text="t('Secret')" />
          <v-btn :value="false" :text="t('Variable')" />
        </v-btn-toggle>
        <v-text-field v-model="form.name" :label="tg('Name')" :placeholder="t('DEPLOY_KEY')" density="compact" hide-details class="min-w-40 flex-1" />
      </div>
      <v-textarea v-model="form.value" :label="t('Value')" rows="2" auto-grow density="compact" hide-details class="font-code" />
      <v-btn type="submit" color="primary" class="self-start" :prepend-icon="mdiPlus" :disabled="!form.name" :text="tg('Save')" />
    </v-form>
  </v-card>
</template>

<i18n lang="json">
{
  "en": {
    "CI secrets and variables": "CI secrets and variables",
    "DEPLOY_KEY": "DEPLOY_KEY",
    "For this repository's workflows: secrets.NAME (hidden here and in logs) and vars.NAME.": "For this repository's workflows: secrets.NAME (hidden here and in logs) and vars.NAME.",
    "Secret": "Secret",
    "Secret {name} saved": "Secret {name} saved",
    "Secret · changed {updatedAt}": "Secret · changed {updatedAt}",
    "Value": "Value",
    "Variable": "Variable",
    "Variable {name} saved": "Variable {name} saved"
  },
  "sl": {
    "CI secrets and variables": "Skrivnosti in spremenljivke CI",
    "DEPLOY_KEY": "DEPLOY_KEY",
    "For this repository's workflows: secrets.NAME (hidden here and in logs) and vars.NAME.": "Za delovne tokove tega repozitorija: secrets.NAME (skrito tukaj in v dnevnikih) in vars.NAME.",
    "Secret": "Skrivnost",
    "Secret {name} saved": "Skrivnost {name} shranjena",
    "Secret · changed {updatedAt}": "Skrivnost · spremenjena {updatedAt}",
    "Value": "Vrednost",
    "Variable": "Spremenljivka",
    "Variable {name} saved": "Spremenljivka {name} shranjena"
  }
}
</i18n>
