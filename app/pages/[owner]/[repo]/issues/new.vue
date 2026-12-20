<script setup lang="ts">
import type { Repo } from '#shared/types/git'
import type { Label } from '#shared/types/issues'

const props = defineProps<{ repo: Repo }>()

definePageMeta({ middleware: 'auth' })
const { owner, name } = props.repo
const api = `/api/repos/${owner}/${name}`
const route = useRoute()
useHead({ title: () => `${t('New issue')} · ${owner}/${name}` })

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
      <form novalidate class="flex flex-col gap-3 max-w-[var(--page-narrow)]" @submit.prevent="submit">
        <app-alert v-if="error" type="error" variant="tonal" density="compact" :text="error" />
        <app-text-field v-model="form.title" :label="t('Title')" autofocus />
        <markdown-editor v-model="form.body" :owner="owner" :repo="name" :rows="10" @submit="form.title && submit()" />
        <div v-if="canWrite" class="flex flex-wrap gap-3">
          <app-select v-model="form.labels" :items="labels ?? []" item-title="name" item-value="id" :label="t('Labels')" multiple chips closable-chips class="min-w-64" hide-details />
          <app-select
            v-model="form.assignees"
            v-model:search="assigneeSearch" autocomplete :items="[...new Set([...form.assignees, ...(people ?? []).map(p => p.name)])]" :label="t('Assignees')"
            multiple chips closable-chips class="min-w-56"
            hide-details
          />
        </div>
        <div class="flex flex-wrap items-center gap-3">
          <app-btn type="submit" color="primary" size="large" :loading="busy" :disabled="!form.title" :text="t('Open issue')" />
          <app-checkbox
            v-model="form.confidential" :label="t('Confidential')" density="compact" hide-details
            :title="t('Only you, the people on it and those who can write to the repository see it')"
          />
        </div>
      </form>
    </div>
  </div>
</template>
