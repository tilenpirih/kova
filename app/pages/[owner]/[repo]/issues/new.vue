<script setup lang="ts">
import type { Repo } from '#shared/types/git'
import type { Label } from '#shared/types/issues'

const props = defineProps<{ repo: Repo }>()
const { t } = useI18n({ useScope: 'local' })
const { t: tg } = useI18n({ useScope: 'global' })

definePageMeta({ middleware: 'auth' })
const { owner, name } = props.repo
const api = `/api/repos/${owner}/${name}`
const route = useRoute()
useHead({ title: () => `New issue · ${owner}/${name}` })

const canWrite = props.repo.access !== 'read'
const { data: labels } = await useFetch<Label[]>(`${api}/labels`)
const assigneeSearch = ref('')
const { data: people } = useFetch('/api/users', { query: { q: refDebounced(assigneeSearch, 250) }, server: false })
const form = reactive({
  title: '',
  body: '',
  labels: [] as number[],
  assignees: [] as string[],
  // From the board's "add" button: straight into that column.
  columnId: route.query.column ? Number(route.query.column) : null,
  // A security report on a public repo, say: only the author, the people on it and those who can write see it.
  confidential: false,
})
const error = ref('')
const busy = ref(false)

async function submit() {
  busy.value = true
  error.value = ''
  try {
    const { number } = await $fetch<{ number: number }>(`${api}/issues`, { method: 'POST', body: form })
    await navigateTo(form.columnId ? repoPath(owner, name, 'board') : repoPath(owner, name, 'issues', String(number)))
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
  <div class="overflow-auto">
    <div class="page-container py-6">
      <v-form class="flex flex-col gap-3 max-w-[var(--page-narrow)]" @submit.prevent="submit">
        <v-alert v-if="error" type="error" variant="tonal" density="compact" :text="error" />
        <v-text-field v-model="form.title" :label="tg('Title')" autofocus />
        <markdown-editor v-model="form.body" :owner="owner" :repo="name" :rows="10" @submit="form.title && submit()" />
        <div v-if="canWrite" class="flex flex-wrap gap-3">
          <v-select v-model="form.labels" :items="labels ?? []" item-title="name" item-value="id" :label="tg('Labels')" multiple chips closable-chips class="min-w-64" hide-details />
          <v-autocomplete
            v-model="form.assignees" v-model:search="assigneeSearch" :items="[...new Set([...form.assignees, ...(people ?? []).map(p => p.name)])]" :label="t('Assignees')"
            multiple chips closable-chips class="min-w-56"
            hide-details
          />
        </div>
        <div class="flex flex-wrap items-center gap-3">
          <v-btn type="submit" color="primary" size="large" :loading="busy" :disabled="!form.title" :text="t('Open issue')" />
          <v-checkbox
            v-model="form.confidential" :label="tg('Confidential')" density="compact" hide-details
            :title="t('Only you, the people on it and those who can write to the repository see it')"
          />
        </div>
      </v-form>
    </div>
  </div>
</template>

<i18n lang="json">
{
  "en": {
    "Assignees": "Assignees",
    "Only you, the people on it and those who can write to the repository see it": "Only you, the people on it and those who can write to the repository see it",
    "Open issue": "Open issue"
  },
  "sl": {
    "Assignees": "Dodeljeni",
    "Only you, the people on it and those who can write to the repository see it": "Vidite jo samo vi, ljudje na njej in tisti, ki lahko pišejo v repozitorij",
    "Open issue": "Odpri zadevo"
  }
}
</i18n>
