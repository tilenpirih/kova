<script setup lang="ts">
import { mdiLockOutline, mdiWeb } from '@mdi/js'

definePageMeta({ middleware: 'auth' })
useHead({ title: 'New repository' })

const route = useRoute()
const user = useUser()
const { data: orgs } = await useFetch('/api/me/orgs')
const owners = computed(() => [user.value!.name, ...(orgs.value ?? []).map(o => o.name)])
const form = reactive({
  owner: String(route.query.owner ?? '') || user.value!.name,
  name: '',
  description: '',
  private: false,
  readme: true,
})
const error = ref('')
const busy = ref(false)

async function submit() {
  busy.value = true
  error.value = ''
  try {
    const repo = await $fetch<{ owner: string, name: string }>('/api/repos', { method: 'POST', body: form })
    await navigateTo(repoPath(repo.owner, repo.name))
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
    <h1 class="text-headline-small mb-4">
      New repository
    </h1>
    <v-form class="flex flex-col gap-3" @submit.prevent="submit">
      <v-alert v-if="error" type="error" variant="tonal" density="compact" :text="error" />
      <div class="flex gap-2 items-start">
        <v-select v-model="form.owner" :items="owners" label="Owner" class="max-w-56" />
        <span class="text-headline-small pt-3">/</span>
        <v-text-field v-model="form.name" label="Repository name" autofocus />
      </div>
      <v-text-field v-model="form.description" label="Description (optional)" />
      <v-radio-group v-model="form.private" hide-details>
        <v-radio :value="false">
          <template #label>
            <div class="flex items-center gap-2">
              <v-icon :icon="mdiWeb" /> <span><b>Public</b>: anyone can see it; you choose who can push.</span>
            </div>
          </template>
        </v-radio>
        <v-radio :value="true">
          <template #label>
            <div class="flex items-center gap-2">
              <v-icon :icon="mdiLockOutline" /> <span><b>Private</b>: only you, the organization's members and collaborators.</span>
            </div>
          </template>
        </v-radio>
      </v-radio-group>
      <v-checkbox v-model="form.readme" label="Start with a README (so it can be cloned right away)" hide-details />
      <v-btn type="submit" color="primary" size="large" class="self-start" :loading="busy" text="Create repository" />
    </v-form>
  </div>
</template>
