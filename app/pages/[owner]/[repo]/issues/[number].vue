<script setup lang="ts">
import type { Repo } from '#shared/types/git'
import type { Commit } from '#shared/types/git'
import type { IssueDetail, Label, Milestone } from '#shared/types/issues'
import { mdiAlertCircleOutline, mdiArrowLeft, mdiCheckCircle, mdiCheckCircleOutline, mdiCloseCircle, mdiCommentTextMultipleOutline, mdiDeleteOutline, mdiFileDocumentMultipleOutline, mdiHistory, mdiLockOutline, mdiPencilOutline, mdiPlay, mdiPlus, mdiRepeat, mdiSourceBranchSync, mdiSourceMerge, mdiSourcePull, mdiStop, mdiTimerOutline, mdiTruckDeliveryOutline } from '@mdi/js'

const props = defineProps<{ repo: Repo }>()
const { t } = useI18n({ useScope: 'local' })
const { t: tg } = useI18n({ useScope: 'global' })

// An issue, or a pull request (an issue with branches: /pull/<n> is this page too, with its commits, files and merge
// box). Each URL sends to the other when it's the other kind, so old links keep working.
definePageMeta({ alias: '/:owner()/:repo()/pull/:number()' })
const { owner, name } = props.repo
const route = useRoute()
const number = computed(() => String(route.params.number))
const api = computed(() => `/api/repos/${owner}/${name}/issues/${number.value}`)
const user = useUser()

const { data: issue, error, refresh } = await useFetch<IssueDetail>(api)
if (error.value)
  throw createError({ statusCode: error.value.statusCode, message: errorMessage(error.value), fatal: true })
const pull = computed(() => issue.value?.pullDetail)
if (issue.value && !!pull.value !== route.path.includes('/pull/'))
  await navigateTo({ path: repoPath(owner, name, pull.value ? 'pull' : 'issues', number.value), query: route.query }, { replace: true })
useHead({ title: () => `${issue.value?.title} · ${pull.value ? t('Pull request') : tg('Issue')} #${number.value}` })

// A pull request's tabs, in the URL: ?tab=commits, ?tab=files.
const router = useRouter()
// The path given too: on its own, a query resolves /pull/<n> (an alias) to /issues/<n>, which sends back here without it.
const pullTab = computed({ get: () => String(route.query.tab ?? 'conversation'), set: tab => router.replace({ path: route.path, query: { ...route.query, tab: tab === 'conversation' ? undefined : tab } }) })
const { data: commits } = useFetch<Commit[]>(() => `/api/repos/${owner}/${name}/pulls/${number.value}/commits`, { server: false, immediate: !!pull.value, default: () => [] })
const diffStyle = useCookie<'split' | 'unified'>('diff-style', { default: () => 'split', maxAge: 365 * 24 * 60 * 60 })
const stateChip = computed(() => {
  const p = pull.value
  if (p?.mergedAt)
    return { icon: mdiSourceMerge, color: 'tertiary', text: tg('Merged') }
  if (issue.value?.state === 'closed')
    return { icon: p ? mdiCloseCircle : mdiCheckCircleOutline, color: p ? 'error' : 'tertiary', text: tg('Closed') }
  if (p?.draft)
    return { icon: mdiSourcePull, color: undefined, text: tg('Draft') }
  return { icon: p ? mdiSourcePull : mdiAlertCircleOutline, color: 'success', text: t('Open') }
})
const { data: labels } = await useFetch<Label[]>(`/api/repos/${owner}/${name}/labels`, { immediate: !!issue.value?.canWrite })
const { data: milestones } = await useFetch<Milestone[]>(`/api/repos/${owner}/${name}/milestones`, { immediate: !!issue.value?.canWrite })
const assigneeSearch = ref('')
const { data: people } = useFetch('/api/users', { query: { q: refDebounced(assigneeSearch, 250) }, server: false, immediate: !!user.value })
const { data: timer } = await useTimer()

async function patch(body: object) {
  try {
    await $fetch(api.value, { method: 'PATCH', body })
    await refresh()
  }
  catch (e) {
    toast.error(e)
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
// A task's checkbox, for whoever may edit the text: its line changes and is saved as an edit would be. Saves go one
// at a time, each from the text the one before sent until the page has caught up, so ticking several in a row (on a
// slow connection, before the first comes back) loses none.
let saving = Promise.resolve()
const sent = new Map<string, string>()
function tick(e: Event, url: string, source: string) {
  const box = e.target as HTMLInputElement
  if (box.dataset.line === undefined)
    return
  const body = toggleTask(sent.get(url) ?? source, Number(box.dataset.line), box.checked)
  if (body === undefined) {
    box.checked = !box.checked
    return toast.error(t('The text changed meanwhile: reload to see it'))
  }
  sent.set(url, body)
  saving = saving.then(async () => {
    await $fetch(url, { method: 'PATCH', body: { body } }).catch(err => {
      box.checked = !box.checked
      toast.error(err)
    })
    await refresh()
    if (sent.get(url) === body)
      sent.delete(url)
  })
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
    toast.error(e)
  }
}
async function review(state: 'approved' | 'changes_requested') {
  try {
    await $fetch(`/api/repos/${owner}/${name}/pulls/${number.value}/review`, { method: 'POST', body: { state, body: comment.value } })
    comment.value = ''
    await refresh()
  }
  catch (e) {
    toast.error(e)
  }
}
// Comments on lines of the diff: in the files tab under their line, in the conversation with where they are. One
// made on an older head whose lines a push changed is outdated (a push carries the rest along, pulls.ts
// carryComments): its line number belongs to that older version, so it shows in the conversation only, as on GitHub.
const outdated = (c: { path: string | null, commitSha: string | null }) => !!c.path && !!c.commitSha && !!pull.value?.headSha && c.commitSha !== pull.value.headSha
const lineComments = computed(() => issue.value?.thread.filter(c => c.path && !outdated(c)) ?? [])
// Your review: line comments waiting in it (only you see them), sent with a verdict from the Files tab's Review menu
// or the conversation's Approve and Ask for changes.
const pending = computed(() => issue.value?.thread.filter(c => c.pending) ?? [])
const reviewMenu = ref(false)
const reviewForm = reactive({ state: 'comment' as 'comment' | 'approved' | 'changes_requested', body: '' })
async function submitReview() {
  try {
    await $fetch(`/api/repos/${owner}/${name}/pulls/${number.value}/review`, { method: 'POST', body: reviewForm })
    Object.assign(reviewForm, { state: 'comment', body: '' })
    reviewMenu.value = false
    toast.success(t('Review sent'))
    await refresh()
  }
  catch (e) {
    toast.error(e)
  }
}
/** The waiting comments go out as a plain review, with what's typed in the comment box. */
function sendPending() {
  Object.assign(reviewForm, { state: 'comment', body: comment.value })
  comment.value = ''
  submitReview()
}
async function discardReview() {
  await $fetch(`/api/repos/${owner}/${name}/pulls/${number.value}/review`, { method: 'DELETE' }).catch(toast.error)
  reviewMenu.value = false
  await refresh()
}
async function commentOnLine(at: { path: string, line: number, startLine?: number, side: 'additions' | 'deletions', body: string, pending: boolean }) {
  try {
    await $fetch(`${api.value}/comments`, { method: 'POST', body: at })
    await refresh()
  }
  catch (e) {
    toast.error(e)
  }
}
async function resolveThread(at: { path: string, line: number, side: string, commitSha: string | null, resolved: boolean }) {
  await $fetch(`/api/repos/${owner}/${name}/pulls/${number.value}/threads`, { method: 'POST', body: at }).catch(toast.error)
  await refresh()
}
async function applySuggestion(comment: number) {
  try {
    await $fetch(`/api/repos/${owner}/${name}/pulls/${number.value}/suggestion`, { method: 'POST', body: { comment } })
    toast.success(t('Applied: a commit on the branch'))
    await refresh()
  }
  catch (e) {
    toast.error(e)
  }
}
// Files you marked viewed, at the version you saw.
const { data: viewed, refresh: refreshViewed } = useFetch<Record<string, string>>(() => `/api/repos/${owner}/${name}/pulls/${number.value}/viewed`, { server: false, immediate: !!issue.value?.pull && !!user.value, default: () => ({}) })
async function markViewed(path: string, blob: string | null) {
  await $fetch(`/api/repos/${owner}/${name}/pulls/${number.value}/viewed`, { method: 'POST', body: { path, blob } }).catch(toast.error)
  await refreshViewed()
}
// Your own comments, edited in place.
const editingComment = ref<number>()
const commentDraft = ref('')
async function saveComment() {
  try {
    await $fetch(`${api.value}/comments/${editingComment.value}`, { method: 'PATCH', body: { body: commentDraft.value } })
    editingComment.value = undefined
    await refresh()
  }
  catch (e) {
    toast.error(e)
  }
}
async function deleteComment(id: number) {
  await $fetch(`${api.value}/comments/${id}`, { method: 'DELETE' }).catch(toast.error)
  await refresh()
}

// Time tracking: the stopwatch, time added by hand, the estimate, and who spent how much.
const timing = computed(() => timer.value && timer.value.owner === owner && timer.value.repo === name && String(timer.value.number) === number.value)
// Started or stopped from the header's chip too: the entry shows, or goes.
watch(() => !!timing.value, () => refresh())
const elapsed = useElapsed(() => timing.value ? timer.value!.startedAt : undefined)
async function track(body: object) {
  try {
    await $fetch(`${api.value}/time`, { method: 'POST', body })
    // `timing` turns, and its watch brings the issue's entries.
    await refreshNuxtData(['timer'])
  }
  catch (e) {
    toast.error(e)
  }
}
// Time typed in (from–to or a duration), new or a correction.
const adding = ref(false)
const editingEntry = ref<IssueDetail['time'][number]>()
const editOpen = computed({ get: () => !!editingEntry.value, set: open => !open && (editingEntry.value = undefined) })
const dates = useDates()
// "acme/site#12": where a moved issue went, or came from.
function movedLink(ref: string) {
  const [path = '', n = ''] = ref.split('#')
  const at = path.lastIndexOf('/')
  return repoPath(path.slice(0, at), path.slice(at + 1), 'issues', n)
}
const estimateText = ref('')
watch(() => issue.value?.estimateMinutes, m => estimateText.value = m ? formatDuration(m * 60) : '', { immediate: true })
function saveEstimate() {
  const seconds = parseDuration(estimateText.value)
  patch({ estimateMinutes: seconds === undefined ? null : Math.round(seconds / 60) })
}
const byPerson = computed(() => {
  const totals = new Map<string, number>()
  // A running stopwatch counts once stopped: its button shows it till then.
  for (const t of issue.value?.time ?? []) {
    if (t.seconds !== null)
      totals.set(t.user, (totals.get(t.user) ?? 0) + t.seconds)
  }
  return [...totals].sort((a, b) => b[1] - a[1])
})
async function deleteTime(id: number) {
  await $fetch(`/api/time/${id}`, { method: 'DELETE' }).catch(toast.error)
  await refresh()
}
const eventText = (kind: string) => ({ closed: t('closed this'), reopened: t('reopened this'), merged: t('merged this') } as Record<string, string>)[kind] ?? kind
const mergeHow = (how: string) => ({ merge: t('merge commit'), squash: t('squashed'), rebase: t('rebased') } as Record<string, string>)[how] ?? how
</script>

<template>
  <div v-if="issue" class="overflow-auto">
    <!-- Files changed takes the whole width, as a commit's and a comparison's diffs do: split diffs need it. -->
    <div class="page-container py-6 flex flex-col gap-4" :class="{ '!max-w-none': pull && pullTab === 'files' }">
      <header class="flex flex-col gap-2 hairline-b pb-4">
        <div v-if="editing" class="flex gap-2">
          <v-text-field v-model="draft.title" :label="tg('Title')" hide-details />
        </div>
        <h1 v-else class="text-headline-small flex flex-wrap items-center gap-2">
          {{ issue.title }} <span class="text-medium-emphasis font-400">#{{ issue.number }}</span>
          <v-spacer />
          <v-btn v-if="issue.canEdit" :prepend-icon="mdiPencilOutline" variant="outlined" size="small" :text="tg('Edit')" @click="edit" />
          <issue-menu :issue="issue" :owner="owner" :name="name" @changed="refresh" />
        </h1>
        <div class="flex flex-wrap items-center gap-2 text-body-medium">
          <v-chip :prepend-icon="stateChip.icon" :color="stateChip.color" variant="flat" :text="stateChip.text" />
          <v-chip
            v-if="issue.confidential" :prepend-icon="mdiLockOutline" color="warning" variant="tonal" :text="tg('Confidential')"
            :title="t('Only its author, the people on it and those who can write see it')"
          />
          <span v-if="pull" class="text-medium-emphasis flex flex-wrap items-center gap-1">

            <i18n-t v-if="pull.mergedAt" tag="span" scope="global" keypath="{name} merged {count} commit into {base} | {name} merged {count} commits into {base}" :plural="pull.ahead">
              <template #name>
                <b>{{ pull.mergedBy ?? tg('Someone') }}</b>
              </template>
              <template #base>
                <nuxt-link :to="repoPath(owner, name, 'tree', pull.base)" class="branch-chip">{{ pull.base }}</nuxt-link>
              </template>
            </i18n-t>
            <i18n-t v-else tag="span" scope="global" keypath="{name} wants to merge {count} commit into {base} | {name} wants to merge {count} commits into {base}" :plural="pull.ahead">
              <template #name>
                <b>{{ issue.author ?? tg('Someone') }}</b>
              </template>
              <template #base>
                <nuxt-link :to="repoPath(owner, name, 'tree', pull.base)" class="branch-chip">{{ pull.base }}</nuxt-link>
              </template>
            </i18n-t>
            <v-icon :icon="mdiArrowLeft" size="14" />
            <nuxt-link v-if="pullHeadPath(owner, name, pull)" :to="pullHeadPath(owner, name, pull)" class="branch-chip">{{ pullHead(pull) }}</nuxt-link>
            <span v-else class="branch-chip">{{ pullHead(pull) }}</span>
          </span>
          <i18n-t v-else scope="global" keypath="{name} opened this {when}" tag="span" class="text-medium-emphasis">
            <template #name>
              <b>{{ issue.author ?? tg('Someone') }}</b>
            </template>
            <template #when>
              {{ timeAgo(issue.createdAt) }}
            </template>
          </i18n-t>
        </div>
        <v-tabs v-if="pull" v-model="pullTab" density="compact" color="primary" class="-mb-4 mt-1">
          <v-tab value="conversation" :prepend-icon="mdiCommentTextMultipleOutline" :text="t('Conversation')" />
          <v-tab value="commits" :prepend-icon="mdiHistory" :text="`${tg('Commits')} ${pull.ahead}`" />
          <v-tab value="files" :prepend-icon="mdiFileDocumentMultipleOutline" :text="t('Files changed')" />
          <v-tab v-if="pull.state === 'conflicts'" value="conflicts" :prepend-icon="mdiSourceBranchSync" :text="t('Conflicts')" base-color="warning" />
        </v-tabs>
      </header>

      <pull-conflicts
        v-if="pull && pullTab === 'conflicts'" :owner="owner" :name="name" :number="Number(number)" class="-mx-4 sm:mx-0"
        @done="refresh().then(() => pullTab = 'conversation')"
      />

      <!-- A pull request's commits and files, the width of the page. -->
      <v-card v-if="pull && pullTab === 'commits'" variant="outlined" class="border-outline-variant">
        <v-list class="py-0">
          <v-list-item v-for="c in commits" :key="c.sha" :to="repoPath(owner, name, 'commit', c.sha)" class="hairline-b">
            <template #prepend>
              <user-avatar :name="c.author" :size="28" class="mr-3" />
            </template>
            <v-list-item-title>{{ c.subject }}</v-list-item-title>
            <v-list-item-subtitle>{{ c.author }} · {{ timeAgo(c.date) }}</v-list-item-subtitle>
            <template #append>
              <code class="font-code text-body-small text-medium-emphasis">{{ c.sha.slice(0, 7) }}</code>
            </template>
          </v-list-item>
        </v-list>
      </v-card>
      <div v-else-if="pull && pullTab === 'files'" class="flex flex-col gap-2 -mx-4 sm:-mx-6 lg:-mx-8">
        <div class="flex justify-end gap-2 px-4">
          <v-btn-toggle v-model="diffStyle" mandatory density="compact" variant="outlined" divided color="primary">
            <v-btn value="split" :text="tg('Split')" size="small" />
            <v-btn value="unified" :text="tg('Unified')" size="small" />
          </v-btn-toggle>
          <v-menu v-if="user && issue.state === 'open' && !pull.mergedAt" v-model="reviewMenu" :close-on-content-click="false" location="bottom end">
            <template #activator="{ props: menu }">
              <v-btn v-bind="menu" color="primary" size="small" :text="pending.length ? t('Finish review · {length}', { length: pending.length }) : tg('Review')" />
            </template>
            <v-card class="w-[min(26rem,calc(100vw-2rem))]">
              <div class="flex flex-col gap-2 p-4">
                <span class="text-title-small">{{ pending.length ? t('Your review: {count} comment waiting | Your review: {count} comments waiting', pending.length) : t('Your review') }}</span>
                <v-textarea v-model="reviewForm.body" :placeholder="t('Leave a comment (optional)')" rows="3" auto-grow hide-details density="compact" />
                <v-radio-group v-model="reviewForm.state" hide-details density="compact">
                  <v-radio value="comment" :label="t('Comment')" />
                  <v-radio value="approved" :label="t('Approve')" :disabled="!pull.canReview" />
                  <v-radio value="changes_requested" :label="t('Ask for changes')" :disabled="!pull.canReview" />
                </v-radio-group>
                <div class="flex gap-2 justify-end">
                  <v-btn v-if="pending.length" variant="text" color="error" :text="t('Discard')" @click="discardReview" />
                  <v-btn color="primary" :text="t('Submit review')" @click="submitReview" />
                </div>
              </div>
            </v-card>
          </v-menu>
        </div>
        <commit-diff
          class="hairline-b min-h-[60dvh]" :src="`/api/repos/${owner}/${name}/pulls/${number}/patch?head=${pull.headSha}`" :diff-style="diffStyle"
          :threads="lineComments" :can-comment="!!user && !pull.mergedAt && issue.state === 'open'" :head-sha="pull.headSha" :can-resolve="issue.canWrite || (!!user && issue.author === user.name)"
          :can-apply="issue.canWrite && !pull.mergedAt && issue.state === 'open'" :viewed="user ? viewed : undefined" review :reviewing="pending.length > 0"
          @comment="commentOnLine" @remove="deleteComment" @resolve="resolveThread" @apply="applySuggestion" @viewed="markViewed"
        />
      </div>

      <div v-show="!pull || pullTab === 'conversation'" class="grid gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <section class="flex flex-col gap-4 min-w-0">
          <v-card variant="outlined" class="border-outline-variant">
            <div class="flex items-center gap-2 px-4 py-2 bg-surface-container-low text-body-small hairline-b">
              <user-avatar v-if="issue.author" :name="issue.author" :size="22" />
              <b>{{ issue.author ?? tg('Someone') }}</b> <span class="text-medium-emphasis" :title="fullDate(issue.createdAt)">{{ timeAgo(issue.createdAt) }}</span>
            </div>
            <div v-if="editing" class="p-3 flex flex-col gap-2">
              <markdown-editor v-model="draft.body" :owner="owner" :repo="name" :rows="8" autofocus @submit="saveEdit" />
              <div class="flex gap-2 justify-end">
                <v-btn variant="text" :text="tg('Cancel')" @click="editing = false" />
                <v-btn color="primary" :text="tg('Save')" @click="saveEdit" />
              </div>
            </div>
            <!-- eslint-disable-next-line vue/no-v-html -- sanitized on the server (server/utils/markdown.ts) -->
            <article v-else v-highlight class="markdown-body px-4 py-3" @change="issue.canEdit && tick($event, api, issue.source)" v-html="(issue.canEdit ? tickable(issue.html) : issue.html) || `<p><em>${t('No description.')}</em></p>`" />
          </v-card>

          <template v-for="c in issue.thread" :key="c.id">
            <v-card v-if="['comment', 'approved', 'changes_requested'].includes(c.kind)" variant="outlined" :class="c.kind === 'approved' ? 'border-success' : c.kind === 'changes_requested' ? 'border-error' : 'border-outline-variant'">
              <!-- Wraps phrase by phrase on a phone, rather than squeezing "approved these changes" into a column. -->
              <div class="flex flex-wrap items-center gap-x-2 px-4 py-1 bg-surface-container-low text-body-small hairline-b whitespace-nowrap">
                <user-avatar v-if="c.author" :name="c.author" :size="22" />
                <b>{{ c.author ?? tg('Someone') }}</b>
                <span v-if="c.kind === 'approved'" class="flex items-center gap-1 text-success"><v-icon :icon="mdiCheckCircle" size="16" />{{ t('approved these changes') }}</span>
                <span v-else-if="c.kind === 'changes_requested'" class="flex items-center gap-1 text-error"><v-icon :icon="mdiCloseCircle" size="16" />{{ t('asked for changes') }}</span>
                <span class="text-medium-emphasis" :title="fullDate(c.createdAt)">{{ timeAgo(c.createdAt) }}</span>
                <span v-if="outdated(c)" class="text-medium-emphasis font-code truncate min-w-0">{{ c.path }}:{{ c.startLine ? `${c.startLine}–${c.line}` : c.line }}</span>
                <nuxt-link v-else-if="c.path" :to="{ path: $route.path, query: { tab: 'files' } }" class="text-primary font-code truncate min-w-0">
                  {{ c.path }}:{{ c.startLine ? `${c.startLine}–${c.line}` : c.line }}
                </nuxt-link>
                <v-chip v-if="outdated(c)" size="x-small" variant="outlined" :text="t('Outdated')" :title="t('The lines it was on have changed since')" />
                <v-chip v-if="c.resolvedBy" size="x-small" variant="tonal" color="success" :text="t('Resolved by {name}', { name: c.resolvedBy })" />
                <v-chip v-if="c.pending" size="x-small" variant="tonal" color="warning" :text="t('Pending')" />
                <span v-if="c.edited" class="text-medium-emphasis">{{ t('· edited') }}</span>
                <v-spacer />
                <v-btn
                  v-if="c.mine && editingComment !== c.id" :icon="mdiPencilOutline" size="x-small" variant="text" :aria-label="t('Edit comment')"
                  @click="editingComment = c.id; commentDraft = c.source"
                />
                <v-btn v-if="c.canEdit" :icon="mdiDeleteOutline" size="x-small" variant="text" :aria-label="t('Delete comment')" @click="deleteComment(c.id)" />
              </div>
              <div v-if="editingComment === c.id" class="p-3 flex flex-col gap-2">
                <markdown-editor v-model="commentDraft" :owner="owner" :repo="name" :rows="4" autofocus @submit="commentDraft.trim() && saveComment()" />
                <div class="flex gap-2 justify-end">
                  <v-btn variant="text" :text="tg('Cancel')" @click="editingComment = undefined" />
                  <v-btn color="primary" :disabled="!commentDraft.trim()" :text="tg('Save')" @click="saveComment" />
                </div>
              </div>
              <!-- eslint-disable-next-line vue/no-v-html -- sanitized on the server -->
              <article v-else-if="c.html" v-highlight class="markdown-body px-4 py-3" @change="c.mine && tick($event, `${api}/comments/${c.id}`, c.source)" v-html="c.mine ? tickable(c.html) : c.html" />
            </v-card>
            <div v-else class="flex flex-wrap items-center gap-x-2 pl-4 text-body-small text-medium-emphasis">
              <v-icon
                :icon="c.kind === 'merged' ? mdiSourceMerge : c.kind.startsWith('moved') ? mdiTruckDeliveryOutline : c.kind === 'closed' ? mdiCheckCircleOutline : mdiAlertCircleOutline"
                :color="c.kind === 'reopened' ? 'success' : 'tertiary'" size="18"
              />
              <b>{{ c.author ?? tg('Someone') }}</b>
              <template v-if="c.kind.startsWith('moved') && c.source">
                {{ c.kind === 'moved_to' ? t('moved this to') : t('moved this here from') }}
                <nuxt-link :to="movedLink(c.source)" class="text-primary">{{ c.source }}</nuxt-link>
              </template>
              <template v-else>
                {{ eventText(c.kind) }}
              </template>
              <template v-if="c.kind === 'merged' && c.source">
                ({{ mergeHow(c.source) }})
              </template>
              <template v-if="c.kind === 'closed' && c.source">
                {{ t('in') }} <nuxt-link v-if="c.source.startsWith('#')" :to="repoPath(owner, name, 'pull', c.source.slice(1))" class="text-primary">{{ c.source }}</nuxt-link>
                <nuxt-link v-else :to="repoPath(owner, name, 'commit', c.source)" class="text-primary font-code">{{ c.source.slice(0, 7) }}</nuxt-link>
              </template>
              {{ timeAgo(c.createdAt) }}
            </div>
          </template>

          <pull-merge-box v-if="pull" :pull="pull" :owner="owner" :name="name" :number="issue.number" :can-edit="issue.canEdit" :can-write="issue.canWrite" @changed="refresh" />

          <div v-if="user" class="flex flex-col gap-2">
            <v-alert v-if="pending.length" type="warning" variant="tonal" density="compact">
              <div class="flex flex-wrap items-center gap-2">
                <span class="flex-1 min-w-48">{{ t('{count} line comment waits in your review: only you see it until you send your review. | {count} line comments wait in your review: only you see them until you send your review.', pending.length) }}</span>
                <v-btn size="small" variant="text" :text="t('Discard')" @click="discardReview" />
                <v-btn size="small" variant="flat" color="warning" :text="t('Send review')" @click="sendPending" />
              </div>
            </v-alert>
            <markdown-editor v-model="comment" :owner="owner" :repo="name" :placeholder="t('Leave a comment')" :rows="4" @submit="comment.trim() && postComment()" />
            <div class="flex gap-2 justify-end">
              <v-btn
                v-if="issue.canEdit && !pull?.mergedAt" variant="outlined" :prepend-icon="issue.state === 'open' ? mdiCheckCircleOutline : mdiAlertCircleOutline"
                :text="issue.state === 'open' ? (comment.trim() ? t('Close with comment') : pull ? t('Close pull request') : t('Close issue')) : t('Reopen')" @click="postComment(issue.state === 'open')"
              />
              <template v-if="pull?.canReview">
                <v-btn variant="outlined" color="error" :text="t('Ask for changes')" @click="review('changes_requested')" />
                <v-btn variant="tonal" color="success" :prepend-icon="mdiCheckCircle" :text="t('Approve')" @click="review('approved')" />
              </template>
              <v-btn color="primary" :disabled="!comment.trim()" :text="t('Comment')" @click="postComment()" />
            </div>
          </div>
          <v-alert v-else type="info" variant="tonal" density="compact">
            <i18n-t tag="span" scope="global" keypath="{signIn} to comment.">
              <template #signIn>
                <nuxt-link :to="{ path: '/login', query: { next: route.fullPath } }" class="text-primary">
                  {{ tg('Sign in') }}
                </nuxt-link>
              </template>
            </i18n-t>
          </v-alert>
        </section>

        <aside class="flex flex-col gap-4">
          <div class="flex flex-col gap-1">
            <span class="text-label-large text-medium-emphasis">{{ t('Assignees') }}</span>
            <v-autocomplete
              v-if="issue.canWrite" v-model:search="assigneeSearch" :model-value="issue.assignees" :items="[...new Set([...issue.assignees, ...(people ?? []).map(p => p.name)])]"
              multiple chips closable-chips :placeholder="t('No one')" density="compact" hide-details @update:model-value="(assignees: string[]) => patch({ assignees })"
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
              <span v-if="!issue.assignees.length" class="text-body-medium">{{ t('No one') }}</span>
            </div>
          </div>
          <div class="flex flex-col gap-1">
            <span class="text-label-large text-medium-emphasis">{{ tg('Labels') }}</span>
            <v-select
              v-if="issue.canWrite" :model-value="issue.labels.map(l => l.id)" :items="labels ?? []" item-title="name" item-value="id" multiple
              :placeholder="tg('None')" density="compact" hide-details @update:model-value="(ids: number[]) => patch({ labels: ids })"
            >
              <template #selection="{ item }">
                <issue-label :name="item.name" :color="item.color" size="small" class="mr-1" />
              </template>
            </v-select>
            <div v-else class="flex flex-wrap gap-1">
              <issue-label v-for="l in issue.labels" :key="l.id" :name="l.name" :color="l.color" />
              <span v-if="!issue.labels.length" class="text-body-medium">{{ tg('None') }}</span>
            </div>
          </div>

          <div v-if="issue.branches.length" class="flex flex-col gap-1">
            <span class="text-label-large text-medium-emphasis">{{ t('Branches') }}</span>
            <div class="flex flex-wrap gap-1">
              <nuxt-link v-for="b in issue.branches" :key="b" :to="repoPath(owner, name, 'tree', b)" class="branch-chip">{{ b }}</nuxt-link>
            </div>
          </div>
          <div v-if="issue.repeat" class="flex flex-col gap-1">
            <span class="text-label-large text-medium-emphasis">{{ t('Repeats') }}</span>
            <span class="text-body-medium flex items-center gap-1">
              <v-icon :icon="mdiRepeat" size="16" />
              <span :title="dates.datetime(issue.repeat.at)">{{ t('{every}, next on {date}', { every: ({ daily: t('Every day'), weekly: t('Every week'), monthly: t('Every month') })[issue.repeat.every], date: dates.date(issue.repeat.at) }) }}</span>
            </span>
          </div>
          <div v-if="issue.canWrite || issue.milestone" class="flex flex-col gap-1">
            <span class="text-label-large text-medium-emphasis">{{ t('Milestone') }}</span>
            <v-select
              v-if="issue.canWrite" :model-value="issue.milestone?.id ?? null"
              :items="[...(milestones ?? []), ...(issue.milestone && !milestones?.some(m => m.id === issue!.milestone!.id) ? [issue.milestone] : [])]"
              item-title="title" item-value="id" :placeholder="tg('None')" density="compact" hide-details clearable
              @update:model-value="(milestone: number | null) => patch({ milestone })"
            />
            <nuxt-link v-else :to="{ path: repoPath(owner, name, 'issues'), query: { milestone: issue.milestone!.id, state: 'all' } }" class="text-body-medium text-primary no-underline">
              {{ issue.milestone!.title }}
            </nuxt-link>
          </div>

          <v-card v-if="issue.canWrite" variant="outlined" class="border-outline-variant">
            <div class="flex items-center gap-2 px-4 pt-3">
              <v-icon :icon="mdiTimerOutline" />
              <span class="text-title-small">{{ tg('Time tracking') }}</span>
            </div>
            <div class="flex flex-col gap-3 p-4">
              <v-btn
                v-if="timing" :prepend-icon="mdiStop" color="error" variant="flat" block
                :text="`${t('Stop')} · ${elapsed ? formatDuration(elapsed, { clock: true }) : '…'}`" @click="track({ action: 'stop' })"
              />
              <v-btn v-else :prepend-icon="mdiPlay" color="primary" variant="flat" block :text="t('Start timer')" @click="track({ action: 'start' })" />

              <div v-if="issue.spentSeconds || issue.estimateMinutes" class="flex justify-between text-body-medium">
                <span>{{ t('Spent') }}</span>
                <b>{{ formatDuration(issue.spentSeconds) }}</b>
              </div>
              <v-progress-linear
                v-if="issue.estimateMinutes" :model-value="issue.spentSeconds / 60 / issue.estimateMinutes * 100" rounded height="6"
                :color="issue.spentSeconds / 60 > issue.estimateMinutes ? 'error' : 'primary'"
              />
              <v-text-field
                v-model="estimateText" :label="t('Estimate')" placeholder="e.g. 4h" density="compact" hide-details
                :error="!!estimateText && parseDuration(estimateText) === undefined" @blur="saveEstimate" @keyup.enter="saveEstimate"
              />

              <v-btn :prepend-icon="mdiPlus" variant="tonal" :text="t('Add time worked')" @click="adding = true" />

              <template v-if="byPerson.length">
                <v-divider />
                <div v-for="[person, seconds] in byPerson" :key="person" class="flex items-center gap-2 text-body-medium">
                  <user-avatar :name="person" :size="22" />
                  <nuxt-link :to="`/${person}`" class="text-primary flex-1">{{ person }}</nuxt-link>
                  <span>{{ formatDuration(seconds) }}</span>
                </div>
                <details class="text-body-small">
                  <summary class="cursor-pointer text-medium-emphasis">
                    {{ t('{count} entry | {count} entries', issue.time.length) }}
                  </summary>
                  <div v-for="entry in issue.time" :key="entry.id" class="flex items-center gap-1 py-1 hairline-b">
                    <span class="flex-1 min-w-0">
                      <b>{{ entry.user }}</b> {{ entry.seconds === null ? t('running') : formatDuration(entry.seconds) }}
                      <span class="text-medium-emphasis"> · {{ dates.date(entry.startedAt) }} {{ dates.time(entry.startedAt) }}</span>
                      <span v-if="entry.note" class="block text-medium-emphasis truncate">{{ entry.note }}</span>
                    </span>
                    <template v-if="entry.user === user?.name && entry.seconds !== null">
                      <v-btn :icon="mdiPencilOutline" size="x-small" variant="text" :aria-label="t('Edit entry')" @click="editingEntry = entry" />
                      <v-btn :icon="mdiDeleteOutline" size="x-small" variant="text" :aria-label="t('Delete entry')" @click="deleteTime(entry.id)" />
                    </template>
                  </div>
                </details>
              </template>
            </div>
          </v-card>
          <div v-else-if="issue.spentSeconds" class="text-body-medium flex items-center gap-2">
            <v-icon :icon="mdiTimerOutline" size="18" /> {{ t('{time} tracked', { time: formatDuration(issue.spentSeconds) }) }}
          </div>
        </aside>
      </div>
    </div>
    <time-entry-dialog v-model="adding" :issue="{ owner, repo: name, number: issue.number, title: issue.title }" @saved="refresh" />
    <time-entry-dialog v-model="editOpen" :entry="editingEntry && { ...editingEntry, issue: { owner, repo: name, number: issue.number, title: issue.title } }" @saved="refresh" />
  </div>
</template>

<i18n lang="json">
{
  "en": {
    "Add time worked": "Add time worked",
    "Applied: a commit on the branch": "Applied: a commit on the branch",
    "Approve": "Approve",
    "Ask for changes": "Ask for changes",
    "Assignees": "Assignees",
    "Branches": "Branches",
    "Close issue": "Close issue",
    "Close pull request": "Close pull request",
    "Close with comment": "Close with comment",
    "Comment": "Comment",
    "Conflicts": "Conflicts",
    "Conversation": "Conversation",
    "Delete comment": "Delete comment",
    "Delete entry": "Delete entry",
    "Discard": "Discard",
    "Edit comment": "Edit comment",
    "Edit entry": "Edit entry",
    "Estimate": "Estimate",
    "Every day": "Every day",
    "Every month": "Every month",
    "Every week": "Every week",
    "Files changed": "Files changed",
    "Finish review · {length}": "Finish review · {length}",
    "Leave a comment": "Leave a comment",
    "Leave a comment (optional)": "Leave a comment (optional)",
    "Milestone": "Milestone",
    "No description.": "No description.",
    "No one": "No one",
    "Only its author, the people on it and those who can write see it": "Only its author, the people on it and those who can write see it",
    "Open": "Open",
    "Outdated": "Outdated",
    "Pending": "Pending",
    "Pull request": "Pull request",
    "Reopen": "Reopen",
    "Repeats": "Repeats",
    "Resolved by {name}": "Resolved by {name}",
    "Review sent": "Review sent",
    "Send review": "Send review",
    "Spent": "Spent",
    "Start timer": "Start timer",
    "Stop": "Stop",
    "Submit review": "Submit review",
    "The lines it was on have changed since": "The lines it was on have changed since",
    "The text changed meanwhile: reload to see it": "The text changed meanwhile: reload to see it",
    "Your review": "Your review",
    "Your review: {count} comment waiting | Your review: {count} comments waiting": "Your review: {count} comment waiting | Your review: {count} comments waiting",
    "approved these changes": "approved these changes",
    "asked for changes": "asked for changes",
    "closed this": "closed this",
    "in": "in",
    "merge commit": "merge commit",
    "merged this": "merged this",
    "moved this here from": "moved this here from",
    "moved this to": "moved this to",
    "rebased": "rebased",
    "reopened this": "reopened this",
    "running": "running",
    "squashed": "squashed",
    "{count} entry | {count} entries": "{count} entry | {count} entries",
    "{count} line comment waits in your review: only you see it until you send your review. | {count} line comments wait in your review: only you see them until you send your review.": "{count} line comment waits in your review: only you see it until you send your review. | {count} line comments wait in your review: only you see them until you send your review.",
    "{every}, next on {date}": "{every}, next on {date}",
    "{time} tracked": "{time} tracked",
    "· edited": "· edited"
  },
  "sl": {
    "Add time worked": "Dodaj opravljeni čas",
    "Applied: a commit on the branch": "Uveljavljeno: commit na veji",
    "Approve": "Odobri",
    "Ask for changes": "Zahtevaj spremembe",
    "Assignees": "Dodeljeni",
    "Branches": "Veje",
    "Close issue": "Zapri zadevo",
    "Close pull request": "Zapri zahtevo za združitev",
    "Close with comment": "Zapri s komentarjem",
    "Comment": "Komentiraj",
    "Conflicts": "Konflikti",
    "Conversation": "Pogovor",
    "Delete comment": "Izbriši komentar",
    "Delete entry": "Izbriši vnos",
    "Discard": "Zavrzi",
    "Edit comment": "Uredi komentar",
    "Edit entry": "Uredi vnos",
    "Estimate": "Ocena",
    "Every day": "Vsak dan",
    "Every month": "Vsak mesec",
    "Every week": "Vsak teden",
    "Files changed": "Spremenjene datoteke",
    "Finish review · {length}": "Zaključi pregled · {length}",
    "Leave a comment": "Napišite komentar",
    "Leave a comment (optional)": "Napišite komentar (neobvezno)",
    "Milestone": "Mejnik",
    "No description.": "Brez opisa.",
    "No one": "Nihče",
    "Only its author, the people on it and those who can write see it": "Vidijo jo samo avtor, ljudje na njej in tisti, ki lahko pišejo",
    "Open": "Odprto",
    "Outdated": "Zastarelo",
    "Pending": "Na čakanju",
    "Pull request": "Zahteva za združitev",
    "Reopen": "Znova odpri",
    "Repeats": "Se ponavlja",
    "Resolved by {name}": "Razrešil/-a {name}",
    "Review sent": "Pregled poslan",
    "Send review": "Pošlji pregled",
    "Spent": "Porabljeno",
    "Start timer": "Zaženi štoparico",
    "Stop": "Ustavi",
    "Submit review": "Oddaj pregled",
    "The lines it was on have changed since": "Vrstice, na katerih je bil, so se medtem spremenile",
    "The text changed meanwhile: reload to see it": "Besedilo se je medtem spremenilo: znova naložite, da ga vidite",
    "Your review": "Vaš pregled",
    "Your review: {count} comment waiting | Your review: {count} comments waiting": "Vaš pregled: čaka {count} komentar | Vaš pregled: čakata {count} komentarja | Vaš pregled: čakajo {count} komentarji | Vaš pregled: čaka {count} komentarjev",
    "approved these changes": "je odobril/-a te spremembe",
    "asked for changes": "je zahteval/-a spremembe",
    "closed this": "je zaprl/-a to",
    "in": "v",
    "merge commit": "commit združitve",
    "merged this": "je združil/-a to",
    "moved this here from": "je to premaknil/-a sem iz",
    "moved this to": "je to premaknil/-a v",
    "rebased": "prestavljeno",
    "reopened this": "je to znova odprl/-a",
    "running": "teče",
    "squashed": "stisnjeno",
    "{count} entry | {count} entries": "{count} vnos | {count} vnosa | {count} vnosi | {count} vnosov",
    "{count} line comment waits in your review: only you see it until you send your review. | {count} line comments wait in your review: only you see them until you send your review.": "V vašem pregledu čaka {count} komentar vrstice: vidite ga samo vi, dokler ne pošljete pregleda. | V vašem pregledu čakata {count} komentarja vrstic: vidite ju samo vi, dokler ne pošljete pregleda. | V vašem pregledu čakajo {count} komentarji vrstic: vidite jih samo vi, dokler ne pošljete pregleda. | V vašem pregledu čaka {count} komentarjev vrstic: vidite jih samo vi, dokler ne pošljete pregleda.",
    "{every}, next on {date}": "{every}, naslednjič {date}",
    "{time} tracked": "beleženo: {time}",
    "· edited": "· urejeno"
  }
}
</i18n>
