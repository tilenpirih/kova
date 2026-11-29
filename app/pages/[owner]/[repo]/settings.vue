<script setup lang="ts">
import type { Repo } from '#shared/types/git'

const props = defineProps<{ repo: Repo }>()
const { owner, name } = props.repo
const api = `/api/repos/${owner}/${name}`
useHead({ title: () => `Settings · ${owner}/${name}` })

const form = reactive({ description: props.repo.description, private: props.repo.private })
const notice = ref<{ type: 'success' | 'error', text: string }>()
async function save() {
  try {
    await $fetch(api, { method: 'PATCH', body: form })
    notice.value = { type: 'success', text: 'Saved' }
    await refreshNuxtData()
  }
  catch (e) {
    notice.value = { type: 'error', text: errorMessage(e) }
  }
}

const confirmName = ref('')
async function remove() {
  try {
    await $fetch(api, { method: 'DELETE' })
    await navigateTo(`/${owner}`)
  }
  catch (e) {
    notice.value = { type: 'error', text: errorMessage(e) }
  }
}
</script>

<template>
  <div class="overflow-auto">
    <div class="page-container py-6 flex flex-col gap-6 max-w-[48rem]">
      <v-snackbar :model-value="!!notice" :color="notice?.type" timeout="3000" @update:model-value="notice = undefined">
        {{ notice?.text }}
      </v-snackbar>
      <v-card variant="outlined" class="border-outline-variant" title="General">
        <v-form class="flex flex-col gap-3 px-4 pb-4" @submit.prevent="save">
          <v-text-field v-model="form.description" label="Description" />
          <v-switch v-model="form.private" label="Private: only members and collaborators can see it" hide-details />
          <v-btn type="submit" color="primary" class="self-start" text="Save" />
        </v-form>
      </v-card>
      <v-card variant="outlined" class="border-error" title="Delete this repository" subtitle="Its code, issues and tracked time go for good.">
        <div class="flex flex-wrap gap-2 px-4 pb-4">
          <v-text-field v-model="confirmName" :label="`Type ${name} to confirm`" hide-details density="compact" class="min-w-64" />
          <v-btn color="error" :disabled="confirmName !== name" text="Delete repository" @click="remove" />
        </div>
      </v-card>
    </div>
  </div>
</template>
