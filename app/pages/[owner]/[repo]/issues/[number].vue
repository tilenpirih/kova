<script setup lang="ts">
import type { Repo } from '#shared/types/git'
import type { IssueDetail, Label } from '#shared/types/issues'
import { mdiAlertCircleOutline, mdiCheckCircleOutline, mdiDeleteOutline, mdiPencilOutline, mdiPlay, mdiPlus, mdiStop, mdiTimerOutline } from '@mdi/js'

const props = defineProps<{ repo: Repo }>()
const { owner, name } = props.repo
const route = useRoute()
const number = computed(() => String(route.params.number))
const api = computed(() => `/api/repos/${owner}/${name}/issues/${number.value}`)
const user = useUser()

const { data: issue, error, refresh } = await useFetch<IssueDetail>(api)
if (error.value)
  throw createError({ statusCode: error.value.statusCode, statusMessage: error.value.statusMessage, fatal: true })
useHead({ title: () => `${issue.value?.title} · Issue #${number.value}` })
const { data: labels } = await useFetch<Label[]>(`/api/repos/${owner}/${name}/labels`, { immediate: !!issue.value?.canWrite })
const assigneeSearch = ref('')
const { data: people } = useFetch('/api/users', { query: { q: refDebounced(assigneeSearch, 250) }, server: false, immediate: !!user.value })
const { data: timer } = await useTimer()

const notice = ref('')
async function patch(body: object) {
  try {
    await $fetch(api.value, { method: 'PATCH', body })
    await refresh()
  }
  catch (e) {
    notice.value = errorMessage(e)
  }
}

// Title and text, edited in place.
const editing = ref(false)
const draft = reactive({ title: '', body: '' })
function edit() {
  Object.assign(draft, { title: issue.value!.title, body: issue.value!.source })
  editing.value = true
}
async function saveEdit() {
  await patch(draft)
  editing.value = false
}

const comment = ref('')
async function postComment(close?: boolean) {
  try {
    if (comment.value.trim())
      await $fetch(`${api.value}/comments`, { method: 'POST', body: { body: comment.value } })
    comment.value = ''
    if (close !== undefined)
      await $fetch(api.value, { method: 'PATCH', body: { state: close ? 'closed' : 'open' } })
    await refresh()
  }
  catch (e) {
    notice.value = errorMessage(e)
  }
}
async function deleteComment(id: number) {
  await $fetch(`${api.value}/comments/${id}`, { method: 'DELETE' }).catch(e => notice.value = errorMessage(e))
  await refresh()
}

// Time tracking: the stopwatch, time added by hand, the estimate, and who spent how much.
const timing = computed(() => timer.value && timer.value.owner === owner && timer.value.repo === name && String(timer.value.number) === number.value)
const elapsed = useElapsed(() => timing.value ? timer.value!.startedAt : undefined)
async function track(body: object) {
  try {
    await $fetch(`${api.value}/time`, { method: 'POST', body })
    await Promise.all([refresh(), refreshNuxtData(['timer'])])
  }
  catch (e) {
    notice.value = errorMessage(e)
  }
}
// Time typed in (from–to or a duration), new or a correction.
const adding = ref(false)
const editingEntry = ref<IssueDetail['time'][number]>()
const editOpen = computed({ get: () => !!editingEntry.value, set: open => !open && (editingEntry.value = undefined) })
const dates = useDates()
const estimateText = ref('')
watch(() => issue.value?.estimateMinutes, m => estimateText.value = m ? formatDuration(m * 60) : '', { immediate: true })
function saveEstimate() {
  const seconds = parseDuration(estimateText.value)
  patch({ estimateMinutes: seconds === undefined ? null : Math.round(seconds / 60) })
}
const byPerson = computed(() => {
  const totals = new Map<string, number>()
  for (const t of issue.value?.time ?? [])
    totals.set(t.user, (totals.get(t.user) ?? 0) + (t.seconds ?? 0))
  return [...totals].sort((a, b) => b[1] - a[1])
})
async function deleteTime(id: number) {
  await $fetch(`/api/time/${id}`, { method: 'DELETE' }).catch(e => notice.value = errorMessage(e))
  await refresh()
}
</script>

<template>
  <div v-if="issue" class="overflow-auto">
    <v-snackbar :model-value="!!notice" color="error" timeout="4000" @update:model-value="notice = ''">
      {{ notice }}
    </v-snackbar>
    <div class="page-container py-6 flex flex-col gap-4">
      <header class="flex flex-col gap-2 hairline-b pb-4">
        <div v-if="editing" class="flex gap-2">
          <v-text-field v-model="draft.title" label="Title" hide-details />
        </div>
        <h1 v-else class="text-headline-small flex flex-wrap items-center gap-2">
          {{ issue.title }} <span class="text-medium-emphasis font-400">#{{ issue.number }}</span>
          <v-spacer />
          <v-btn v-if="issue.canEdit" :prepend-icon="mdiPencilOutline" variant="outlined" size="small" text="Edit" @click="edit" />
        </h1>
        <div class="flex items-center gap-2 text-body-medium">
          <v-chip
            :prepend-icon="issue.state === 'open' ? mdiAlertCircleOutline : mdiCheckCircleOutline" :color="issue.state === 'open' ? 'success' : 'tertiary'"
            variant="flat" :text="issue.state === 'open' ? 'Open' : 'Closed'"
          />
          <span class="text-medium-emphasis"><b>{{ issue.author ?? 'Someone' }}</b> opened this {{ timeAgo(issue.createdAt) }}</span>
        </div>
      </header>

      <div class="grid gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <section class="flex flex-col gap-4 min-w-0">
          <v-card variant="outlined" class="border-outline-variant">
            <div class="flex items-center gap-2 px-4 py-2 bg-surface-container-low text-body-small hairline-b">
              <user-avatar v-if="issue.author" :name="issue.author" :size="22" />
              <b>{{ issue.author ?? 'Someone' }}</b> <span class="text-medium-emphasis" :title="fullDate(issue.createdAt)">{{ timeAgo(issue.createdAt) }}</span>
            </div>
            <div v-if="editing" class="p-3 flex flex-col gap-2">
              <markdown-editor v-model="draft.body" :owner="owner" :repo="name" :rows="8" />
              <div class="flex gap-2 justify-end">
                <v-btn variant="text" text="Cancel" @click="editing = false" />
                <v-btn color="primary" text="Save" @click="saveEdit" />
              </div>
            </div>
            <!-- eslint-disable-next-line vue/no-v-html -- sanitized on the server (server/utils/markdown.ts) -->
            <article v-else class="markdown-body px-4 py-3" v-html="issue.html || '<p><em>No description.</em></p>'" />
          </v-card>

          <template v-for="c in issue.thread" :key="c.id">
            <v-card v-if="c.kind === 'comment'" variant="outlined" class="border-outline-variant">
              <div class="flex items-center gap-2 px-4 py-1 bg-surface-container-low text-body-small hairline-b">
                <user-avatar v-if="c.author" :name="c.author" :size="22" />
                <b>{{ c.author ?? 'Someone' }}</b> <span class="text-medium-emphasis" :title="fullDate(c.createdAt)">{{ timeAgo(c.createdAt) }}</span>
                <v-spacer />
                <v-btn v-if="c.canEdit" :icon="mdiDeleteOutline" size="x-small" variant="text" aria-label="Delete comment" @click="deleteComment(c.id)" />
              </div>
              <!-- eslint-disable-next-line vue/no-v-html -- sanitized on the server -->
              <article class="markdown-body px-4 py-3" v-html="c.html" />
            </v-card>
            <div v-else class="flex items-center gap-2 pl-4 text-body-small text-medium-emphasis">
              <v-icon :icon="c.kind === 'closed' ? mdiCheckCircleOutline : mdiAlertCircleOutline" :color="c.kind === 'closed' ? 'tertiary' : 'success'" size="18" />
              <b>{{ c.author ?? 'Someone' }}</b> {{ c.kind }} this {{ timeAgo(c.createdAt) }}
            </div>
          </template>

          <div v-if="user" class="flex flex-col gap-2">
            <markdown-editor v-model="comment" :owner="owner" :repo="name" placeholder="Leave a comment" :rows="4" />
            <div class="flex gap-2 justify-end">
              <v-btn
                v-if="issue.canEdit" variant="outlined" :prepend-icon="issue.state === 'open' ? mdiCheckCircleOutline : mdiAlertCircleOutline"
                :text="issue.state === 'open' ? (comment.trim() ? 'Close with comment' : 'Close issue') : 'Reopen'" @click="postComment(issue.state === 'open')"
              />
              <v-btn color="primary" :disabled="!comment.trim()" text="Comment" @click="postComment()" />
            </div>
          </div>
          <v-alert v-else type="info" variant="tonal" density="compact">
            <nuxt-link :to="{ path: '/login', query: { next: route.fullPath } }" class="text-primary">
              Sign in
            </nuxt-link> to comment.
          </v-alert>
        </section>

        <aside class="flex flex-col gap-4">
          <div class="flex flex-col gap-1">
            <span class="text-label-large text-medium-emphasis">Assignees</span>
            <v-autocomplete
              v-if="issue.canWrite" v-model:search="assigneeSearch" :model-value="issue.assignees" :items="[...new Set([...issue.assignees, ...(people ?? []).map(p => p.name)])]"
              multiple chips closable-chips placeholder="No one" density="compact" hide-details @update:model-value="(assignees: string[]) => patch({ assignees })"
            >
              <template #chip="{ props: chip, item }">
                <v-chip v-bind="chip" size="small" class="pl-1">
                  <user-avatar :name="item" :size="18" :tooltip="false" class="mr-1" />{{ item }}
                </v-chip>
              </template>
              <template #item="{ props: itemProps, item }">
                <v-list-item v-bind="itemProps">
                  <template #prepend>
                    <user-avatar :name="item" :size="24" :tooltip="false" class="mr-3" />
                  </template>
                </v-list-item>
              </template>
            </v-autocomplete>
            <div v-else class="flex flex-wrap gap-2">
              <span v-for="a in issue.assignees" :key="a" class="flex items-center gap-1 text-body-medium"><user-avatar :name="a" :size="22" />{{ a }}</span>
              <span v-if="!issue.assignees.length" class="text-body-medium">No one</span>
            </div>
          </div>
          <div class="flex flex-col gap-1">
            <span class="text-label-large text-medium-emphasis">Labels</span>
            <v-select
              v-if="issue.canWrite" :model-value="issue.labels.map(l => l.id)" :items="labels ?? []" item-title="name" item-value="id" multiple
              placeholder="None" density="compact" hide-details @update:model-value="(ids: number[]) => patch({ labels: ids })"
            >
              <template #selection="{ item }">
                <issue-label :name="item.name" :color="item.color" size="small" class="mr-1" />
              </template>
            </v-select>
            <div v-else class="flex flex-wrap gap-1">
              <issue-label v-for="l in issue.labels" :key="l.id" :name="l.name" :color="l.color" />
              <span v-if="!issue.labels.length" class="text-body-medium">None</span>
            </div>
          </div>

          <v-card v-if="issue.canWrite" variant="outlined" class="border-outline-variant">
            <div class="flex items-center gap-2 px-4 pt-3">
              <v-icon :icon="mdiTimerOutline" />
              <span class="text-title-small">Time tracking</span>
            </div>
            <div class="flex flex-col gap-3 p-4">
              <v-btn
                v-if="timing" :prepend-icon="mdiStop" color="error" variant="flat" block
                :text="`Stop · ${elapsed ? formatDuration(elapsed, { clock: true }) : '…'}`" @click="track({ action: 'stop' })"
              />
              <v-btn v-else :prepend-icon="mdiPlay" color="primary" variant="flat" block text="Start timer" @click="track({ action: 'start' })" />

              <div class="flex justify-between text-body-medium">
                <span>Spent</span>
                <b>{{ formatDuration(issue.spentSeconds) }}</b>
              </div>
              <v-progress-linear
                v-if="issue.estimateMinutes" :model-value="issue.spentSeconds / 60 / issue.estimateMinutes * 100" rounded height="6"
                :color="issue.spentSeconds / 60 > issue.estimateMinutes ? 'error' : 'primary'"
              />
              <v-text-field
                v-model="estimateText" label="Estimate" placeholder="e.g. 4h" density="compact" hide-details
                :error="!!estimateText && parseDuration(estimateText) === undefined" @blur="saveEstimate" @keyup.enter="saveEstimate"
              />

              <v-btn :prepend-icon="mdiPlus" variant="tonal" text="Add time worked" @click="adding = true" />

              <template v-if="byPerson.length">
                <v-divider />
                <div v-for="[person, seconds] in byPerson" :key="person" class="flex items-center gap-2 text-body-medium">
                  <user-avatar :name="person" :size="22" />
                  <nuxt-link :to="`/${person}`" class="text-primary flex-1">{{ person }}</nuxt-link>
                  <span>{{ formatDuration(seconds) }}</span>
                </div>
                <details class="text-body-small">
                  <summary class="cursor-pointer text-medium-emphasis">
                    {{ issue.time.length }} {{ issue.time.length === 1 ? 'entry' : 'entries' }}
                  </summary>
                  <div v-for="t in issue.time" :key="t.id" class="flex items-center gap-1 py-1 hairline-b">
                    <span class="flex-1 min-w-0">
                      <b>{{ t.user }}</b> {{ t.seconds === null ? 'running' : formatDuration(t.seconds) }}
                      <span class="text-medium-emphasis"> · {{ dates.date(t.startedAt) }} {{ dates.time(t.startedAt) }}</span>
                      <span v-if="t.note" class="block text-medium-emphasis truncate">{{ t.note }}</span>
                    </span>
                    <template v-if="t.user === user?.name && t.seconds !== null">
                      <v-btn :icon="mdiPencilOutline" size="x-small" variant="text" aria-label="Edit entry" @click="editingEntry = t" />
                      <v-btn :icon="mdiDeleteOutline" size="x-small" variant="text" aria-label="Delete entry" @click="deleteTime(t.id)" />
                    </template>
                  </div>
                </details>
              </template>
            </div>
          </v-card>
          <div v-else-if="issue.spentSeconds" class="text-body-medium flex items-center gap-2">
            <v-icon :icon="mdiTimerOutline" size="18" /> {{ formatDuration(issue.spentSeconds) }} tracked
          </div>
        </aside>
      </div>
    </div>
    <time-entry-dialog v-model="adding" :issue="{ owner, repo: name, number: issue.number, title: issue.title }" @saved="refresh" />
    <time-entry-dialog v-model="editOpen" :entry="editingEntry && { ...editingEntry, issue: { owner, repo: name, number: issue.number, title: issue.title } }" @saved="refresh" />
  </div>
</template>
