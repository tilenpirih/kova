<script setup lang="ts">
import type { Repo } from '#shared/types/git'
import type { IssueTemplate, Label, Milestone, Templates } from '#shared/types/issues'
import type { Answers } from '#shared/utils/issueForm'
import { mdiOpenInNew } from '@mdi/js'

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
  useFetch<Templates>(`${api}/issues/templates`, { default: () => ({ issues: [], blank: true, links: [], pull: '' }) }),
])
const assigneeSearch = ref('')
const { data: people } = useFetch('/api/users', { query: { q: refDebounced(assigneeSearch, 250) }, server: false, immediate: canWrite })
// Kept in the tab until it's opened: a reload doesn't lose them.
const title = useTextDraft(() => `new-title:${owner}/${name}`)
const body = useTextDraft(() => `new-body:${owner}/${name}`)
// A form's answers instead of a text, as JSON: { file, answers }.
const kept = useTextDraft(() => `new-form:${owner}/${name}`)
const form = reactive({
  labels: [] as number[],
  assignees: [] as string[],
  milestone: route.query.milestone ? Number(route.query.milestone) : null as number | null,
  // From the board's "add" button: straight into that column.
  columnId: route.query.column ? Number(route.query.column) : null,
  // A security report on a public repo, say: only the author, the people on it and those who can write see it.
  confidential: false,
})

// The repo's own templates (.github/ISSUE_TEMPLATE): the one picked fills the form, or asks its questions (*.yml), as
// far as nothing was written.
const template = ref<string>()
const picked = computed(() => templates.value.issues.find(x => x.file === template.value))
const fields = computed(() => picked.value?.fields)
const answers = ref<Answers>({})
// Sent with a question left: the form says which.
const tried = ref(false)
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)
function untouched() {
  return fields.value
    ? same(answers.value, freshAnswers(fields.value))
    : !body.value.trim() || templates.value.issues.some(x => x.body === body.value)
}
watch(answers, value => {
  kept.value = fields.value && !untouched() ? JSON.stringify({ file: template.value, answers: value }) : ''
})
// Those without write access can't start from nothing if the repo doesn't want it (blank_issues_enabled: false).
const blank = canWrite || templates.value.blank
async function start(from?: IssueTemplate) {
  if (!untouched() && !await confirmed({ title: t('Replace what you wrote?'), action: t('Replace') }))
    return
  const last = picked.value
  template.value = from?.file ?? ''
  if (!title.value.trim() || title.value === last?.title)
    title.value = from?.title ?? ''
  body.value = from?.body ?? ''
  answers.value = freshAnswers(from?.fields ?? [])
  tried.value = false
  form.labels = labels.value.filter(l => from?.labels.some(x => x.toLowerCase() === l.name.toLowerCase())).map(l => l.id)
  form.assignees = canWrite ? from?.assignees ?? [] : []
}
// A link can fill it in: ?title=, ?body=, ?template=bug.md, and a form's questions by their ids. After useTextDraft,
// which reads the draft on mounting.
onMounted(async () => {
  const { issues } = templates.value
  if (kept.value) {
    const draft = JSON.parse(kept.value) as { file: string, answers: Answers }
    const from = issues.find(x => x.file === draft.file && x.fields)
    if (from) {
      const typed = title.value
      await start(from)
      title.value = typed || title.value
      // Only what the form still asks.
      answers.value = Object.fromEntries(Object.entries(answers.value).map(([id, fresh]) => [id, Array.isArray(fresh) === Array.isArray(draft.answers[id]) ? draft.answers[id]! : fresh]))
      return
    }
  }
  if (body.value || title.value)
    return !blank && start(issues[0])
  const from = issues.find(x => x.file === route.query.template) ?? (issues.length === 1 || !blank ? issues[0] : undefined)
  if (from)
    await start(from)
  if (route.query.title)
    title.value = String(route.query.title)
  if (route.query.body)
    body.value = String(route.query.body)
  for (const f of from?.fields ?? []) {
    if (typeof answers.value[f.id] === 'string' && route.query[f.id])
      answers.value = { ...answers.value, [f.id]: String(route.query[f.id]) }
  }
})

const error = ref('')
const busy = ref(false)
async function submit() {
  if (busy.value || !title.value.trim())
    return
  const missing = fields.value && unanswered(fields.value, answers.value)[0]
  if (missing) {
    tried.value = true
    return document.getElementById(`field-${missing.id}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' })
  }
  busy.value = true
  error.value = ''
  try {
    const { number } = await $fetch<{ number: number }>(`${api}/issues`, { method: 'POST', body: { ...form, title: title.value, body: fields.value ? formBody(fields.value, answers.value) : body.value } })
    title.value = body.value = kept.value = ''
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
      <div v-if="templates.issues.length > 1 || (templates.issues.length && blank) || templates.links.length" class="flex flex-wrap items-center gap-2" role="group" :aria-label="t('Start from')">
        <span class="text-body-medium text-medium-emphasis">{{ t('Start from') }}</span>
        <v-chip
          v-for="x in templates.issues" :key="x.file" :variant="template === x.file ? 'flat' : 'outlined'" :color="template === x.file ? 'primary' : undefined"
          :text="x.name" :title="x.about || undefined" @click="start(x)"
        />
        <v-chip v-if="blank" :variant="template === '' ? 'flat' : 'outlined'" :color="template === '' ? 'primary' : undefined" :text="t('Blank')" @click="start()" />
        <v-chip v-for="l in templates.links" :key="l.url" variant="text" :href="l.url" target="_blank" rel="noopener" :text="l.name" :title="l.about || undefined" :append-icon="mdiOpenInNew" />
      </div>
      <p v-if="picked?.about" class="text-body-medium text-medium-emphasis -mt-2">
        {{ picked.about }}
      </p>
      <v-alert v-if="error" type="error" variant="tonal" density="compact" :text="error" />
      <div class="grid gap-6" :class="{ 'lg:grid-cols-[minmax(0,1fr)_18rem]': canWrite }">
        <div class="flex flex-col gap-3 min-w-0">
          <v-text-field v-model="title" :label="t('Title')" maxlength="250" hide-details autofocus />
          <issue-form v-if="fields" v-model="answers" :owner="owner" :repo="name" :fields="fields" :tried="tried" @submit="submit" />
          <markdown-editor v-else v-model="body" :owner="owner" :repo="name" :rows="12" :placeholder="t('What happens, what should happen, and how to get there')" @submit="submit" />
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
          >
            <template #chip="{ props: chip, item }">
              <v-chip v-bind="chip" :close-label="t('Remove {name}', { name: item })" />
            </template>
          </v-autocomplete>
          <pick-list v-model="form.labels" :items="labels" item-title="name" item-value="id" :label="t('Labels')" multiple density="compact" hide-details>
            <template #selection="{ item }">
              <issue-label :name="item.name" :color="item.color" size="small" class="mr-1" />
            </template>
          </pick-list>
          <pick-list v-if="milestones.length" v-model="form.milestone" :items="milestones" item-title="title" item-value="id" :label="t('Milestone')" clearable density="compact" hide-details />
        </aside>
      </div>
    </v-form>
  </div>
</template>
