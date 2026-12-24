<script setup lang="ts">
import type { Repo } from '#shared/types/git'
import type { IssueTemplate, Label, Milestone, Templates } from '#shared/types/issues'

const props = defineProps<{ repo: Repo }>()

definePageMeta({ middleware: 'auth' })
const { owner, name } = props.repo
const api = `/api/repos/${encodeURIComponent(owner)}/${name}`
const route = useRoute()
useHead({ title: () => `${t('New issue')} · ${owner}/${name}` })

const canWrite = props.repo.access !== 'read'
const [{ data: labels }, { data: milestones }, { data: templates }] = await Promise.all([
  useFetch<Label[]>(`${api}/labels`, { immediate: canWrite, default: () => [] }),
  useFetch<Milestone[]>(`${api}/milestones`, { immediate: canWrite, default: () => [] }),
  useFetch<Templates>(`${api}/issues/templates`, { default: () => ({ issues: [], pull: '' }) }),
])
const assigneeSearch = ref('')
const { data: people } = useFetch('/api/users', { query: { q: refDebounced(assigneeSearch, 250) }, server: false, immediate: canWrite })
// Kept in the tab until it's opened: a reload doesn't lose them.
const title = useTextDraft(() => `new-title:${owner}/${name}`)
const body = useTextDraft(() => `new-body:${owner}/${name}`)
const form = reactive({
  labels: [] as number[],
  assignees: [] as string[],
  milestone: route.query.milestone ? Number(route.query.milestone) : null as number | null,
  // From the board's "add" button: straight into that column.
  columnId: route.query.column ? Number(route.query.column) : null,
  // A security report on a public repo, say: only the author, the people on it and those who can write see it.
  confidential: false,
})

// The repo's own templates (.github/ISSUE_TEMPLATE/*.md): the one picked fills the form, as far as nothing was written.
const template = ref<string>()
const untouched = () => !body.value.trim() || templates.value.issues.some(x => x.body === body.value)
async function start(from?: IssueTemplate) {
  if (!untouched() && !await confirmed({ title: t('Replace what you wrote?'), action: t('Replace') }))
    return
  const last = templates.value.issues.find(x => x.file === template.value)
  template.value = from?.file ?? ''
  if (!title.value.trim() || title.value === last?.title)
    title.value = from?.title ?? ''
  body.value = from?.body ?? ''
  form.labels = labels.value.filter(l => from?.labels.some(x => x.toLowerCase() === l.name.toLowerCase())).map(l => l.id)
  form.assignees = canWrite ? from?.assignees ?? [] : []
}
// A link can fill it in: ?title=, ?body=, ?template=bug.md. After useTextDraft, which reads the draft on mounting.
onMounted(() => {
  if (body.value || title.value)
    return
  const from = templates.value.issues.find(x => x.file === route.query.template) ?? (templates.value.issues.length === 1 ? templates.value.issues[0] : undefined)
  if (from)
    start(from)
  if (route.query.title)
    title.value = String(route.query.title)
  if (route.query.body)
    body.value = String(route.query.body)
})

const error = ref('')
const busy = ref(false)
async function submit() {
  if (busy.value || !title.value.trim())
    return
  busy.value = true
  error.value = ''
  try {
    const { number } = await $fetch<{ number: number }>(`${api}/issues`, { method: 'POST', body: { ...form, title: title.value, body: body.value } })
    title.value = body.value = ''
    refreshNuxtData(repoKey(owner, name))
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
    <v-form class="page-container py-6 flex flex-col gap-4" @submit.prevent="submit">
      <h1 class="text-headline-small">
        {{ t('New issue') }}
      </h1>
      <div v-if="templates.issues.length > 1" class="flex flex-wrap items-center gap-2" role="group" :aria-label="t('Start from')">
        <span class="text-body-medium text-medium-emphasis">{{ t('Start from') }}</span>
        <v-chip
          v-for="x in templates.issues" :key="x.file" :variant="template === x.file ? 'flat' : 'outlined'" :color="template === x.file ? 'primary' : undefined"
          :text="x.name" :title="x.about || undefined" @click="start(x)"
        />
        <v-chip :variant="template === '' ? 'flat' : 'outlined'" :color="template === '' ? 'primary' : undefined" :text="t('Blank')" @click="start()" />
      </div>
      <v-alert v-if="error" type="error" variant="tonal" density="compact" :text="error" />
      <div class="grid gap-6" :class="{ 'lg:grid-cols-[minmax(0,1fr)_18rem]': canWrite }">
        <div class="flex flex-col gap-3 min-w-0">
          <v-text-field v-model="title" :label="t('Title')" maxlength="250" hide-details autofocus />
          <markdown-editor v-model="body" :owner="owner" :repo="name" :rows="12" :placeholder="t('What happens, what should happen, and how to get there')" @submit="submit" />
          <div class="flex flex-wrap items-center gap-3">
            <v-checkbox
              v-model="form.confidential" :label="t('Confidential')" density="compact" hide-details class="flex-none"
              :title="t('Only you, the people on it and those who can write to the repository see it')"
            />
            <v-spacer />
            <v-btn type="submit" color="primary" :loading="busy" :disabled="!title.trim()" :text="t('Open issue')" />
          </div>
        </div>
        <aside v-if="canWrite" class="flex flex-col gap-3 self-start">
          <v-autocomplete
            v-model="form.assignees" v-model:search="assigneeSearch" :items="[...new Set([...form.assignees, ...(people ?? []).map(p => p.name)])]" :label="t('Assignees')"
            multiple chips closable-chips density="compact" hide-details
          />
          <v-select v-model="form.labels" :items="labels" item-title="name" item-value="id" :label="t('Labels')" multiple density="compact" hide-details>
            <template #selection="{ item }">
              <issue-label :name="item.name" :color="item.color" size="small" class="mr-1" />
            </template>
          </v-select>
          <v-select v-if="milestones.length" v-model="form.milestone" :items="milestones" item-title="title" item-value="id" :label="t('Milestone')" clearable density="compact" hide-details />
        </aside>
      </div>
    </v-form>
  </div>
</template>
