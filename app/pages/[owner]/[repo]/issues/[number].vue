<script setup lang="ts">
import type { Commit, Repo } from '#shared/types/git'
import type { IssueComment, IssueDetail, Label, Milestone, Reaction } from '#shared/types/issues'
import { mdiAlertCircleOutline, mdiArrowLeft, mdiCalendarOutline, mdiCheckCircle, mdiCheckCircleOutline, mdiCloseCircle, mdiCommentOffOutline, mdiCommentOutline, mdiCommentRemoveOutline, mdiCommentTextMultipleOutline, mdiFileDocumentMultipleOutline, mdiFileReplaceOutline, mdiHistory, mdiLinkVariant, mdiLockOutline, mdiPencilOutline, mdiRepeat, mdiSourceBranch, mdiSourceBranchSync, mdiSourceMerge, mdiSourcePull, mdiTruckDeliveryOutline, mdiUnfoldMoreHorizontal } from '@mdi/js'

const props = defineProps<{ repo: Repo }>()

// An issue, or a pull request (an issue with branches: /pull/<n> is this page too, with its commits, files and merge
// box). Each URL sends to the other when it's the other kind, so old links keep working.
definePageMeta({ alias: '/:owner()/:repo()/pull/:number()' })
const { owner, name } = props.repo
const route = useRoute()
const number = computed(() => String(route.params.number))
const api = computed(() => `/api/repos/${owner}/${name}/issues/${number.value}`)
const pullApi = computed(() => `/api/repos/${owner}/${name}/pulls/${number.value}`)
const user = useUser()

// A long conversation shows its start and its end (index.get.ts), more of it when asked or when a link goes there.
const last = ref(100)
const from = ref<string>()
const { data: issue, error, refresh, status } = await useLiveFetch<IssueDetail>(api, { query: { last, from } })
if (error.value)
  throw createError({ statusCode: error.value.statusCode, message: errorMessage(error.value), fatal: true })
const pull = computed(() => issue.value?.pullDetail)
if (issue.value && !!pull.value !== route.path.includes('/pull/'))
  await navigateTo({ path: repoPath(owner, name, pull.value ? 'pull' : 'issues', number.value), query: route.query, hash: route.hash }, { replace: true })
useHead({ title: () => `${issue.value?.title} · ${pull.value ? t('Pull request') : t('Issue')} #${number.value}` })
usePreview(() => issue.value && { title: `${issue.value.title} · ${owner}/${name} #${issue.value.number}`, description: excerpt(issue.value.source), of: issue.value.author })
// Closed, merged or open again: the counts on the repo's tabs.
watch(() => issue.value?.state, () => refreshNuxtData(repoKey(owner, name)))
// What others did meanwhile: looked up when you come back to the page, and while its checks run or it waits
// to merge by itself.
useRefreshOnReturn(refresh)
// A link to a comment that isn't among those shown (the browser alone knows it: it's after the "#").
async function reveal() {
  const id = /^#comment-(\d+)$/.exec(route.hash)?.[1]
  if (!id || !issue.value?.hidden || issue.value.thread.some(c => c.id === Number(id)))
    return
  from.value = id
  await until(() => issue.value?.thread.some(c => c.id === Number(id))).toBe(true, { timeout: 10_000 })
  await nextTick()
  document.getElementById(route.hash.slice(1))?.scrollIntoView()
}
onMounted(reveal)
watch(() => route.hash, reveal)
useRefreshWhile(refresh, () => !!pull.value && issue.value?.state === 'open' && (!!pull.value.autoMerge || pull.value.checks.some(c => c.state === 'pending')))

// A pull request's tabs, in the URL: ?tab=commits, ?tab=files.
const router = useRouter()
// The path given too: on its own, a query resolves /pull/<n> (an alias) to /issues/<n>, which sends back here without it.
const pullTab = computed({ get: () => String(route.query.tab ?? 'conversation'), set: tab => router.replace({ path: route.path, query: { ...route.query, tab: tab === 'conversation' ? undefined : tab } }) })
// Asked again when a push moves its head.
const { data: commits, status: commitsStatus } = useFetch<Commit[]>(() => `${pullApi.value}/commits`, { server: false, immediate: !!pull.value, watch: [() => pull.value?.headSha], default: () => [] })
const { diffStyle } = useDiffStyle()
if (pull.value)
  useViewer('CommitDiff', pullTab.value === 'files')
const stateChip = computed(() => {
  const p = pull.value
  if (p?.mergedAt)
    return { icon: mdiSourceMerge, color: 'tertiary', text: t('Merged') }
  if (issue.value?.state === 'closed')
    return { icon: p ? mdiCloseCircle : mdiCheckCircleOutline, color: p ? 'error' : 'tertiary', text: t('Closed') }
  if (p?.draft)
    return { icon: mdiSourcePull, color: undefined, text: t('Draft') }
  return { icon: p ? mdiSourcePull : mdiAlertCircleOutline, color: 'success', text: t('Open') }
})
const { data: labels } = await useFetch<Label[]>(`/api/repos/${owner}/${name}/labels`, { immediate: !!issue.value?.canWrite })
const { data: milestones } = await useFetch<Milestone[]>(`/api/repos/${owner}/${name}/milestones`, { immediate: !!issue.value?.canWrite })
const assigneeSearch = ref('')
const { data: people } = useFetch('/api/users', { query: { q: refDebounced(assigneeSearch, 250) }, server: false, immediate: !!user.value })

/**
 * One thing at a time: its name in `busy` spins its button and holds the others, so a double click doesn't comment
 * twice. The page follows; an error is shown, and `fn` can stop with one. Whether it went through.
 */
const busy = ref<string>()
async function act(what: string, fn: () => Promise<unknown>) {
  if (busy.value)
    return false
  busy.value = what
  try {
    await fn()
    await refresh()
    return true
  }
  catch (e) {
    toast.error(e)
    return false
  }
  finally {
    busy.value = undefined
  }
}

/** Changes the issue; `shown` at once, so two labels picked in a row both stay. */
let changes = 0
async function patch(body: object, shown: Partial<IssueDetail>) {
  issue.value = { ...issue.value!, ...shown }
  const mine = ++changes
  await $fetch(api.value, { method: 'PATCH', body }).catch(toast.error)
  // The last of several: an earlier one's answer would show the page as it was before the later ones.
  if (mine === changes)
    await refresh()
}

// Title and text, edited in place; only what changed is sent, so it doesn't undo what someone else changed in the other.
const editing = ref(false)
const draft = reactive({ title: '', body: '' })
function edit() {
  Object.assign(draft, { title: issue.value!.title, body: issue.value!.source })
  editing.value = true
}
async function saveEdit() {
  const { title, source } = issue.value!
  const body = { ...(draft.title !== title && { title: draft.title }), ...(draft.body !== source && { body: draft.body }) }
  if (!Object.keys(body).length || await act('edit', () => $fetch(api.value, { method: 'PATCH', body })))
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

/** Your emoji on the issue's text (no comment) or a comment: shown at once, then saved. */
async function react(comment: number | undefined, emoji: string, on: boolean) {
  const me = user.value!.name
  const change = (list: Reaction[] = []) => {
    const others = list.map(r => r.emoji === emoji ? { ...r, mine: on, people: [...r.people.filter(p => p !== me), ...(on ? [me] : [])] } : r)
    return (on && !others.some(r => r.emoji === emoji) ? [...others, { emoji, people: [me], mine: true }] : others).filter(r => r.people.length)
  }
  const now = issue.value!
  issue.value = comment === undefined
    ? { ...now, reactions: change(now.reactions) }
    : { ...now, thread: now.thread.map(c => c.id === comment ? { ...c, reactions: change(c.reactions) } : c) }
  await $fetch(`${api.value}/reactions`, { method: 'PUT', body: { emoji, on, comment } }).catch(e => {
    toast.error(e)
    return refresh()
  })
}

// What's typed stays in the tab until it's sent: a reload or a look at another page doesn't lose it.
const talking = computed(() => [...new Set([issue.value?.author, ...(issue.value?.assignees ?? []), ...(issue.value?.thread.map(c => c.author) ?? [])])].filter(name => name && name !== user.value?.name) as string[])
const comment = useTextDraft(() => `${owner}/${name}#${number.value}`)
const reply = useTemplateRef<{ focus: () => void }>('reply')
async function quote(text: string) {
  comment.value = comment.value.trim() ? `${comment.value.trimEnd()}\n\n${text}` : text
  await nextTick()
  reply.value?.focus()
}
function postComment(close?: boolean) {
  return act(close === undefined ? 'comment' : 'state', async () => {
    if (comment.value.trim())
      await $fetch(`${api.value}/comments`, { method: 'POST', body: { body: comment.value } })
    comment.value = ''
    if (close !== undefined)
      await $fetch(api.value, { method: 'PATCH', body: { state: close ? 'closed' : 'open' } })
  })
}
function review(state: 'approved' | 'changes_requested') {
  return act(state, async () => {
    await $fetch(`${pullApi.value}/review`, { method: 'POST', body: { state, body: comment.value, sha: pull.value?.headSha ?? undefined } })
    comment.value = ''
  })
}
// Comments on lines of the diff: in the files tab under their line, in the conversation with where they are. One
// made on an older head whose lines a push changed is outdated (a push carries the rest along, pulls.ts
// carryComments): its line number belongs to that older version, so it shows in the conversation only, as on GitHub.
const outdated = (c: { path: string | null, commitSha: string | null }) => !!c.path && !!c.commitSha && !!pull.value?.headSha && c.commitSha !== pull.value.headSha
const lineComments = computed(() => issue.value?.thread.filter(c => c.path && !outdated(c)) ?? [])
const lines = (c: { startLine: number | null, line: number | null }) => c.startLine ? `${c.startLine}–${c.line}` : c.line
// Your review: line comments waiting in it (only you see them), sent with a verdict from the Files tab's Review menu
// or the conversation's Approve and Ask for changes.
const pending = computed(() => issue.value?.thread.filter(c => c.pending) ?? [])
const reviewMenu = ref(false)
const reviewForm = reactive({ state: 'comment' as 'comment' | 'approved' | 'changes_requested', body: '' })
async function submitReview() {
  if (await act('review', () => $fetch(`${pullApi.value}/review`, { method: 'POST', body: { ...reviewForm, sha: pull.value?.headSha ?? undefined } }))) {
    Object.assign(reviewForm, { state: 'comment', body: '' })
    reviewMenu.value = false
    toast.success(t('Review sent'))
  }
}
/** The waiting comments go out as a plain review, with what's typed in the comment box. */
function sendPending() {
  return act('review', async () => {
    await $fetch(`${pullApi.value}/review`, { method: 'POST', body: { state: 'comment', body: comment.value, sha: pull.value?.headSha ?? undefined } })
    comment.value = ''
  })
}
async function discardReview() {
  const count = pending.value.length
  if (!await confirmed({ title: t('Discard your review?'), text: t('Its {count} comment goes with it; nobody else saw it. | Its {count} comments go with it; nobody else saw them.', count), action: t('Discard') }))
    return
  if (await act('discard', () => $fetch(`${pullApi.value}/review`, { method: 'DELETE' })))
    reviewMenu.value = false
}
/** Saves a comment on a line of the diff; whether it did (its box stays open if not). */
async function commentOnLine(at: { path: string, line: number, startLine?: number, side: 'additions' | 'deletions', body: string, pending: boolean }) {
  return act('line', () => $fetch(`${api.value}/comments`, { method: 'POST', body: at }))
}
const blocking = ref(false)
// Its due date's field, once there is one or someone sets it ("⋯").
const settingDue = ref(false)
const canResolve = computed(() => !!issue.value && (issue.value.canWrite || (!!user.value && issue.value.author === user.value.name)))
// In the conversation a thread is resolved at its first comment: an outdated one is nowhere else.
const threadOf = (c: { path: string | null, line: number | null, side: string | null, commitSha: string | null }) => `${c.path}\0${c.side}\0${c.line}\0${c.commitSha}`
const threadStarts = computed(() => {
  const seen = new Set<string>()
  return new Set(issue.value?.thread.filter(c => c.path && c.line && !c.pending && !seen.has(threadOf(c)) && seen.add(threadOf(c))).map(c => c.id))
})
const resolveThread = (at: { path: string, line: number, side: string, commitSha: string | null, resolved: boolean }) => act('resolve', () => $fetch(`${pullApi.value}/threads`, { method: 'POST', body: at }))
const canApply = computed(() => !!issue.value?.canWrite && !!pull.value && !pull.value.mergedAt && !pull.value.headOwner && issue.value.state === 'open')
// Suggestions that could go in now, and those picked to go in together: one commit, one CI run.
const suggestions = computed(() => canApply.value ? lineComments.value.filter(c => c.side === 'additions' && !c.resolvedBy && !c.pending && suggestionOf(c.source)).map(c => c.id) : [])
const batch = ref<number[]>([])
const picked = computed(() => batch.value.filter(id => suggestions.value.includes(id)))
const pick = (comment: number) => batch.value = picked.value.includes(comment) ? picked.value.filter(id => id !== comment) : [...picked.value, comment]
async function applySuggestion(comment: number | number[]) {
  if (await act('apply', () => $fetch(`${pullApi.value}/suggestion`, { method: 'POST', body: { comment } })))
    toast.success(t('Applied: a commit on the branch'))
}
// The Files tab shows all changes, or only those that came after your last review.
const sinceReview = computed({
  get: () => !!pull.value?.reviewedSha && route.query.since === 'review',
  set: on => router.replace({ path: route.path, query: { ...route.query, since: on ? 'review' : undefined } }),
})
// There, the old side is what you reviewed, not the base that comments on deleted lines are about.
const shownThreads = computed(() => sinceReview.value ? lineComments.value.filter(c => c.side === 'additions') : lineComments.value)
// Files you marked viewed, at the version you saw.
const { data: viewed, refresh: refreshViewed } = useLiveFetch<Record<string, string>>(() => `${pullApi.value}/viewed`, { server: false, immediate: !!issue.value?.pull && !!user.value, default: () => ({}) })
async function markViewed(path: string, blob: string | null) {
  await $fetch(`${pullApi.value}/viewed`, { method: 'POST', body: { path, blob } }).catch(toast.error)
  await refreshViewed()
}
// Your own comments, edited in place.
const editingComment = ref<number>()
const commentDraft = ref('')
async function saveComment() {
  if (commentDraft.value.trim() && await act('save', () => $fetch(`${api.value}/comments/${editingComment.value}`, { method: 'PATCH', body: { body: commentDraft.value } })))
    editingComment.value = undefined
}
async function deleteComment(id: number) {
  if (await confirmed({ title: t('Delete this comment?'), action: t('Delete') }))
    await act('delete', () => $fetch(`${api.value}/comments/${id}`, { method: 'DELETE' }))
}

const dates = useDates()
// "acme/site#12": where a moved issue went, or came from; where one was mentioned.
function movedLink(ref: string, isPull = false) {
  const [path = '', n = ''] = ref.split('#')
  const at = path.lastIndexOf('/')
  return repoPath(path.slice(0, at), path.slice(at + 1), isPull ? 'pull' : 'issues', n)
}
const eventText = (kind: string) => ({ closed: t('closed this'), reopened: t('reopened this'), merged: t('merged this'), mentioned: t('mentioned this in'), locked: t('locked the conversation'), unlocked: t('unlocked the conversation') } as Record<string, string>)[kind] ?? kind
const EVENT_ICONS: Record<string, string> = { merged: mdiSourceMerge, moved_to: mdiTruckDeliveryOutline, moved_from: mdiTruckDeliveryOutline, closed: mdiCheckCircleOutline, base: mdiSourceBranch, mentioned: mdiLinkVariant, due: mdiCalendarOutline, locked: mdiCommentOffOutline, unlocked: mdiCommentOutline, dismissed: mdiCommentRemoveOutline }
function fromIcon({ isPull, state }: NonNullable<IssueComment['from']>) {
  if (state === 'merged')
    return { icon: mdiSourceMerge, color: 'tertiary', text: t('Merged') }
  if (state === 'closed')
    return { icon: isPull ? mdiCloseCircle : mdiCheckCircleOutline, color: isPull ? 'error' : 'tertiary', text: t('Closed') }
  return { icon: isPull ? mdiSourcePull : mdiAlertCircleOutline, color: 'success', text: t('Open') }
}
const mergeHow = (how: string) => ({ merge: t('merge commit'), squash: t('squashed'), rebase: t('rebased') } as Record<string, string>)[how] ?? how
</script>

<template>
  <div v-if="issue" class="overflow-auto">
    <!-- Files changed takes the whole width, as a commit's and a comparison's diffs do: split diffs need it. -->
    <div class="page-container py-6 flex flex-col gap-4" :class="{ '!max-w-none': pull && pullTab === 'files' }">
      <header class="flex flex-col gap-2 hairline-b pb-4">
        <v-text-field v-if="editing" v-model="draft.title" :label="t('Title')" hide-details @keydown.enter.prevent="saveEdit" />
        <div v-else class="flex items-start gap-1">
          <h1 class="text-headline-small flex-1 min-w-0 wrap-anywhere">
            {{ issue.title }} <span class="text-medium-emphasis font-400">#{{ issue.number }}</span>
          </h1>
          <v-btn v-if="issue.canEdit" :prepend-icon="mdiPencilOutline" variant="outlined" size="small" class="icon-on-phone mt-0.5" :aria-label="t('Edit')" :text="t('Edit')" @click="edit" />
          <issue-menu :issue="issue" :repo="repo" @changed="refresh" @block="blocking = true" @due="settingDue = true" />
        </div>
        <div class="flex flex-wrap items-center gap-2 text-body-medium">
          <v-chip :prepend-icon="stateChip.icon" :color="stateChip.color" variant="flat" :text="stateChip.text" />
          <v-chip
            v-if="issue.confidential" :prepend-icon="mdiLockOutline" color="warning" variant="tonal" :text="t('Confidential')"
            :title="t('Only its author, the people on it and those who can write see it')"
          />
          <v-chip v-if="issue.locked" :prepend-icon="mdiCommentOffOutline" variant="tonal" :text="t('Locked')" :title="t('Only people with write access can comment')" />
          <span v-if="pull" class="text-medium-emphasis flex flex-wrap items-center gap-1">

            <i18n-t v-if="pull.mergedAt" tag="span" keypath="{name} merged {count} commit into {base} | {name} merged {count} commits into {base}" :plural="pull.ahead">
              <template #name>
                <b>{{ pull.mergedBy ?? t('Someone') }}</b>
              </template>
              <template #base>
                <nuxt-link :to="repoPath(owner, name, 'tree', pull.base)" class="branch-chip">{{ pull.base }}</nuxt-link>
              </template>
            </i18n-t>
            <i18n-t v-else tag="span" keypath="{name} wants to merge {count} commit into {base} | {name} wants to merge {count} commits into {base}" :plural="pull.ahead">
              <template #name>
                <b>{{ issue.author ?? t('Someone') }}</b>
              </template>
              <template #base>
                <nuxt-link :to="repoPath(owner, name, 'tree', pull.base)" class="branch-chip">{{ pull.base }}</nuxt-link>
              </template>
            </i18n-t>
            <v-icon :icon="mdiArrowLeft" size="14" />
            <nuxt-link v-if="pullHeadPath(owner, name, pull)" :to="pullHeadPath(owner, name, pull)" class="branch-chip">{{ pullHead(pull) }}</nuxt-link>
            <span v-else class="branch-chip">{{ pullHead(pull) }}</span>
          </span>
          <i18n-t v-else keypath="{name} opened this {when}" tag="span" class="text-medium-emphasis">
            <template #name>
              <b>{{ issue.author ?? t('Someone') }}</b>
            </template>
            <template #when>
              {{ timeAgo(issue.createdAt) }}
            </template>
          </i18n-t>
        </div>
        <v-tabs v-if="pull" v-model="pullTab" density="compact" color="primary" show-arrows class="-mb-4 mt-1">
          <v-tab value="conversation" :prepend-icon="mdiCommentTextMultipleOutline" :text="t('Conversation')" />
          <v-tab value="commits" :prepend-icon="mdiHistory" :text="`${t('Commits')} ${pull.ahead}`" />
          <v-tab value="files" :prepend-icon="mdiFileDocumentMultipleOutline" :text="t('Files changed')" />
          <v-tab v-if="pull.state === 'conflicts'" value="conflicts" :prepend-icon="mdiSourceBranchSync" :text="t('Conflicts')" base-color="warning" />
        </v-tabs>
      </header>

      <lazy-pull-conflicts
        v-if="pull && pullTab === 'conflicts'" :owner="owner" :name="name" :number="Number(number)" class="-mx-4 sm:mx-0"
        @done="refresh().then(() => pullTab = 'conversation')"
      />

      <!-- A pull request's commits and files, the width of the page. -->
      <v-card v-if="pull && pullTab === 'commits'" variant="outlined" class="border-outline-variant">
        <v-progress-linear v-if="!['success', 'error'].includes(commitsStatus)" indeterminate />
        <!-- Plain rows, as on the compare page. -->
        <div @click="followLink">
          <a v-for="c in commits" :key="c.sha" :href="repoPath(owner, name, 'commit', c.sha)" class="row-link hairline-b flex items-center gap-3 px-4 py-2">
            <user-avatar :name="c.author" :size="28" />
            <span class="min-w-0 flex-1">
              <span class="block truncate text-body-large">{{ c.subject }}</span>
              <span class="block text-body-medium text-medium-emphasis">{{ c.author }} · {{ timeAgo(c.date) }}</span>
            </span>
            <span class="font-code text-body-small text-medium-emphasis">{{ c.sha.slice(0, 7) }}</span>
          </a>
        </div>
        <p v-if="commits.length && pull.ahead > commits.length" class="px-4 py-2 text-body-small text-medium-emphasis">
          {{ t('the newest {count} here', commits.length) }}
        </p>
      </v-card>
      <div v-else-if="pull && pullTab === 'files'" class="flex flex-col gap-2 -mx-4 sm:-mx-6 lg:-mx-8">
        <div class="flex flex-wrap items-center justify-end gap-2 px-4">
          <v-btn-toggle v-if="pull.reviewedSha" v-model="sinceReview" mandatory density="compact" variant="outlined" divided class="me-auto" :aria-label="t('Changes shown')">
            <v-btn :value="false" size="small" :text="t('All changes')" />
            <v-btn :value="true" size="small" :text="t('Since your review')" />
          </v-btn-toggle>
          <v-btn
            v-if="suggestions.length > 1" size="small" variant="tonal" color="primary" :prepend-icon="mdiFileReplaceOutline" :loading="busy === 'apply'" :disabled="!!busy"
            :title="t('One commit on the branch with all of them')"
            :text="picked.length ? t('Apply {count} suggestion | Apply {count} suggestions', picked.length) : t('Apply all {count} suggestions', { count: suggestions.length })"
            @click="applySuggestion(picked.length ? picked : suggestions)"
          />
          <diff-options />
          <v-menu v-if="user && issue.state === 'open' && !pull.mergedAt" v-model="reviewMenu" :close-on-content-click="false" location="bottom end">
            <template #activator="{ props: menu }">
              <v-btn v-bind="menu" color="primary" size="small" :text="pending.length ? t('Finish review · {length}', { length: pending.length }) : t('Review')" />
            </template>
            <v-card class="w-[min(26rem,calc(100vw-2rem))]">
              <div class="flex flex-col gap-2 p-4">
                <span class="text-title-small">{{ pending.length ? t('Your review: {count} comment waiting | Your review: {count} comments waiting', pending.length) : t('Your review') }}</span>
                <v-textarea v-model="reviewForm.body" :placeholder="t('Leave a comment (optional)')" rows="3" auto-grow hide-details density="compact" />
                <v-radio-group v-model="reviewForm.state" :aria-label="t('Your review')" hide-details density="compact">
                  <v-radio value="comment" :label="t('Comment')" />
                  <v-radio value="approved" :label="t('Approve')" :disabled="!pull.canReview" />
                  <v-radio value="changes_requested" :label="t('Ask for changes')" :disabled="!pull.canReview" />
                </v-radio-group>
                <div class="flex gap-2 justify-end">
                  <v-btn v-if="pending.length" variant="text" color="error" :disabled="!!busy" :text="t('Discard')" @click="discardReview" />
                  <v-btn
                    color="primary" :loading="busy === 'review'" :disabled="!!busy || (reviewForm.state === 'comment' && !pending.length && !reviewForm.body.trim())"
                    :text="t('Submit review')" @click="submitReview"
                  />
                </div>
              </div>
            </v-card>
          </v-menu>
        </div>
        <lazy-commit-diff
          class="hairline-b min-h-[60dvh]" :src="`/api/repos/${owner}/${name}/pulls/${number}/patch?head=${pull.headSha}${sinceReview ? '&since=review' : ''}`" :diff-style="diffStyle"
          :picture="(side, path) => pictureUrl(owner, name, side === 'after' ? pull!.headSha : sinceReview ? pull!.reviewedSha : pull!.mergeBase, path)"
          :threads="shownThreads" :new-only="sinceReview" :can-comment="!!user && !pull.mergedAt && issue.state === 'open'" :head-sha="pull.headSha" :can-resolve="canResolve"
          :can-apply="canApply" :picked="suggestions.length > 1 ? picked : undefined" :viewed="user ? viewed : undefined" review :reviewing="pending.length > 0"
          :on-comment="commentOnLine" @remove="deleteComment" @resolve="resolveThread" @apply="applySuggestion" @pick="pick" @viewed="markViewed"
        />
      </div>

      <div v-show="!pull || pullTab === 'conversation'" class="grid gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <section class="flex flex-col gap-4 min-w-0">
          <comment-card
            :anchor="`issue-${issue.number}`" :author="issue.author" :created-at="issue.createdAt" :source="issue.source" :html="issue.html" :empty="t('No description.')"
            :reactions="issue.reactions" :ticking="issue.canEdit" :can-edit="issue.canEdit" :editing="editing"
            @tick="issue.canEdit && tick($event, api, issue.source)" @react="(emoji, on) => react(undefined, emoji, on)" @quote="quote" @edit="edit"
          >
            <markdown-editor v-model="draft.body" :owner="owner" :repo="name" :people="talking" :rows="8" autofocus @submit="saveEdit" />
            <div class="flex gap-2 justify-end">
              <v-btn variant="text" :text="t('Cancel')" @click="editing = false" />
              <v-btn color="primary" :loading="busy === 'edit'" :disabled="!draft.title.trim()" :text="t('Save')" @click="saveEdit" />
            </div>
          </comment-card>

          <template v-for="(c, i) in issue.thread" :key="c.id">
            <comment-card
              v-if="['comment', 'approved', 'changes_requested'].includes(c.kind)" :anchor="`comment-${c.id}`" :author="c.author" :created-at="c.createdAt" :source="c.source" :html="c.html"
              :class="!c.stale && { 'border-success': c.kind === 'approved', 'border-error': c.kind === 'changes_requested' }"
              :reactions="c.pending ? undefined : c.reactions" :ticking="c.mine" :can-edit="c.mine" :can-delete="c.canEdit" :edited="c.edited" :editing="editingComment === c.id"
              @tick="c.mine && tick($event, `${api}/comments/${c.id}`, c.source)" @react="(emoji, on) => react(c.id, emoji, on)" @quote="quote"
              @edit="editingComment = c.id; commentDraft = c.source" @remove="deleteComment(c.id)"
            >
              <template #verdict>
                <span v-if="c.kind === 'approved'" class="flex items-center gap-1" :class="c.stale ? 'text-medium-emphasis' : 'text-success'"><v-icon :icon="mdiCheckCircle" size="16" />{{ t('approved these changes') }}</span>
                <span v-else-if="c.kind === 'changes_requested'" class="flex items-center gap-1" :class="c.stale ? 'text-medium-emphasis' : 'text-error'"><v-icon :icon="mdiCloseCircle" size="16" />{{ t('asked for changes') }}</span>
              </template>
              <template #about>
                <span v-if="outdated(c)" class="text-medium-emphasis font-code truncate min-w-0">{{ c.path }}:{{ lines(c) }}</span>
                <nuxt-link v-else-if="c.path" :to="{ path: route.path, query: { tab: 'files' } }" class="text-primary font-code truncate min-w-0">{{ c.path }}:{{ lines(c) }}</nuxt-link>
                <v-chip v-if="outdated(c)" size="x-small" variant="outlined" :text="t('Outdated')" :title="t('The lines it was on have changed since')" />
                <v-chip v-if="c.dismissed" size="x-small" variant="outlined" :text="t('Dismissed')" :title="t('This review doesn\'t count any more')" />
                <v-chip v-else-if="c.stale" size="x-small" variant="outlined" :text="t('Before the last changes')" :title="t('It changed since: this approval doesn\'t count any more')" />
                <v-chip v-if="c.resolvedBy" size="x-small" variant="tonal" color="success" :text="t('Resolved by {name}', { name: c.resolvedBy })" />
                <v-btn
                  v-if="threadStarts.has(c.id) && canResolve" variant="text" size="x-small" :text="c.resolvedBy ? t('Unresolve') : t('Resolve')"
                  @click="resolveThread({ path: c.path!, line: c.line!, side: c.side!, commitSha: c.commitSha, resolved: !c.resolvedBy })"
                />
                <v-chip v-if="c.pending" size="x-small" variant="tonal" color="warning" :text="t('Pending')" />
              </template>
              <markdown-editor v-model="commentDraft" :owner="owner" :repo="name" :people="talking" :rows="4" autofocus @submit="saveComment" />
              <div class="flex gap-2 justify-end">
                <v-btn variant="text" :text="t('Cancel')" @click="editingComment = undefined" />
                <v-btn color="primary" :loading="busy === 'save'" :disabled="!commentDraft.trim()" :text="t('Save')" @click="saveComment" />
              </div>
            </comment-card>
            <div v-else class="flex flex-wrap items-center gap-x-2 pl-4 text-body-small text-medium-emphasis">
              <v-icon :icon="EVENT_ICONS[c.kind] ?? mdiAlertCircleOutline" :color="c.kind === 'reopened' ? 'success' : 'tertiary'" size="18" />
              <b>{{ c.author ?? t('Someone') }}</b>
              <template v-if="c.kind.startsWith('moved') && c.source">
                {{ c.kind === 'moved_to' ? t('moved this to') : t('moved this here from') }}
                <nuxt-link :to="movedLink(c.source)" class="text-primary">{{ c.source }}</nuxt-link>
              </template>
              <i18n-t v-else-if="c.kind === 'base'" keypath="changed the base from {from} to {to}" tag="span">
                <template #from>
                  <span class="branch-chip">{{ c.source.split(' ')[0] }}</span>
                </template>
                <template #to>
                  <span class="branch-chip">{{ c.source.split(' ')[1] }}</span>
                </template>
              </i18n-t>
              <i18n-t v-else-if="c.kind === 'dismissed'" keypath="dismissed the review of {name}" tag="span">
                <template #name>
                  <b>{{ c.source }}</b>
                </template>
              </i18n-t>
              <template v-else-if="c.kind === 'due'">
                {{ c.source ? t('set the due date to {date}', { date: dates.formatDay(c.source) }) : t('took the due date off') }}
              </template>
              <template v-else>
                {{ eventText(c.kind) }}
              </template>
              <template v-if="c.from">
                <v-icon :icon="fromIcon(c.from).icon" :color="fromIcon(c.from).color" size="16" :title="fromIcon(c.from).text" />
                <nuxt-link :to="movedLink(`${c.from.repo}#${c.from.number}`, c.from.isPull)" class="row-link min-w-0 wrap-anywhere">
                  <span class="text-on-surface">{{ c.from.title }}</span> {{ c.from.repo === `${owner}/${name}` ? '' : c.from.repo }}#{{ c.from.number }}
                </nuxt-link>
              </template>
              <template v-if="c.kind === 'merged' && c.source">
                ({{ mergeHow(c.source) }})
              </template>
              <template v-if="c.kind === 'closed' && c.source">
                {{ t('in') }} <nuxt-link v-if="c.source.startsWith('#')" :to="repoPath(owner, name, 'pull', c.source.slice(1))" class="text-primary">{{ c.source }}</nuxt-link>
                <nuxt-link v-else :to="repoPath(owner, name, 'commit', c.source)" class="text-primary font-code">{{ c.source.slice(0, 7) }}</nuxt-link>
              </template>
              <span :title="fullDate(c.createdAt)">{{ timeAgo(c.createdAt) }}</span>
            </div>
            <v-btn
              v-if="issue.hidden && i === 9" variant="tonal" :prepend-icon="mdiUnfoldMoreHorizontal" :loading="status === 'pending'"
              :text="t('Show more ({count} hidden)', { count: issue.hidden })" @click="last = issue.thread.length + 200"
            />
          </template>

          <pull-merge-box v-if="pull" :pull="pull" :owner="owner" :name="name" :number="issue.number" :can-edit="issue.canEdit" :can-write="issue.canWrite" @changed="refresh" />

          <v-alert v-if="user && issue.locked && !issue.canWrite" type="info" variant="tonal" density="compact" :icon="mdiCommentOffOutline" :text="t('The conversation is locked: only people with write access can comment.')" />
          <div v-else-if="user" class="flex flex-col gap-2">
            <v-alert v-if="pending.length" type="warning" variant="tonal" density="compact">
              <div class="flex flex-wrap items-center gap-2">
                <span class="flex-1 min-w-48">{{ t('{count} line comment waits in your review: only you see it until you send your review. | {count} line comments wait in your review: only you see them until you send your review.', pending.length) }}</span>
                <v-btn size="small" variant="text" :disabled="!!busy" :text="t('Discard')" @click="discardReview" />
                <v-btn size="small" variant="flat" color="warning" :loading="busy === 'review'" :disabled="!!busy" :text="t('Send review')" @click="sendPending" />
              </div>
            </v-alert>
            <markdown-editor ref="reply" v-model="comment" :owner="owner" :repo="name" :people="talking" :placeholder="t('Leave a comment')" :rows="4" @submit="comment.trim() && postComment()" />
            <div class="flex flex-wrap gap-2 justify-end">
              <v-btn
                v-if="issue.canEdit && !pull?.mergedAt" variant="outlined" :prepend-icon="issue.state === 'open' ? mdiCheckCircleOutline : mdiAlertCircleOutline"
                :loading="busy === 'state'" :disabled="!!busy"
                :text="issue.state === 'open' ? (comment.trim() ? t('Close with comment') : pull ? t('Close pull request') : t('Close issue')) : t('Reopen')" @click="postComment(issue.state === 'open')"
              />
              <template v-if="pull?.canReview">
                <v-btn variant="outlined" color="error" :loading="busy === 'changes_requested'" :disabled="!!busy" :text="t('Ask for changes')" @click="review('changes_requested')" />
                <v-btn variant="tonal" color="success" :prepend-icon="mdiCheckCircle" :loading="busy === 'approved'" :disabled="!!busy" :text="t('Approve')" @click="review('approved')" />
              </template>
              <v-btn color="primary" :loading="busy === 'comment'" :disabled="!!busy || !comment.trim()" :text="t('Comment')" @click="postComment()" />
            </div>
          </div>
          <v-alert v-else type="info" variant="tonal" density="compact">
            <i18n-t tag="span" keypath="{signIn} to comment.">
              <template #signIn>
                <nuxt-link :to="{ path: '/login', query: { next: route.fullPath } }" class="text-primary">
                  {{ t('Sign in') }}
                </nuxt-link>
              </template>
            </i18n-t>
          </v-alert>
        </section>

        <aside class="flex flex-col gap-4">
          <pull-reviewers v-if="pull" :pull="pull" :author="issue.author" :owner="owner" :name="name" :number="issue.number" :can-edit="issue.canEdit" @changed="refresh" />
          <div class="flex flex-col gap-1">
            <span class="text-label-large text-medium-emphasis">{{ t('Assignees') }}</span>
            <v-autocomplete
              v-if="issue.canWrite" v-model:search="assigneeSearch" :model-value="issue.assignees" :items="[...new Set([...issue.assignees, ...(people ?? []).map(p => p.name)])]"
              multiple chips closable-chips :placeholder="t('No one')" :aria-label="t('Assignees')" density="compact" hide-details @update:model-value="(assignees: string[]) => patch({ assignees }, { assignees })"
            >
              <template #chip="{ props: chip, item }">
                <v-chip v-bind="chip" size="small" class="pl-1" :close-label="t('Remove {name}', { name: item })">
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
            <span class="text-label-large text-medium-emphasis">{{ t('Labels') }}</span>
            <pick-list
              v-if="issue.canWrite" :model-value="issue.labels.map(l => l.id)" :items="labels ?? []" item-title="name" item-value="id" multiple
              :placeholder="t('None')" :aria-label="t('Labels')" density="compact" hide-details @update:model-value="(ids: number[]) => patch({ labels: ids }, { labels: (labels ?? []).filter(l => ids.includes(l.id)) })"
            >
              <template #selection="{ item }">
                <issue-label :name="item.name" :color="item.color" size="small" class="mr-1" />
              </template>
            </pick-list>
            <div v-else class="flex flex-wrap gap-1">
              <issue-label v-for="l in issue.labels" :key="l.id" :name="l.name" :color="l.color" />
              <span v-if="!issue.labels.length" class="text-body-medium">{{ t('None') }}</span>
            </div>
          </div>

          <issue-blockers v-if="!pull" v-model="blocking" :issue="issue" :owner="owner" :name="name" @changed="refresh" />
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
          <div v-if="issue.dueOn || settingDue" class="flex flex-col gap-1">
            <span class="text-label-large" :class="overdue(issue) ? 'text-error' : 'text-medium-emphasis'">{{ overdue(issue) ? t('Overdue') : t('Due date') }}</span>
            <date-field
              v-if="issue.canWrite" :model-value="issue.dueOn" :aria-label="t('Due date')" density="compact" hide-details clearable
              @update:model-value="day => (day ?? null) !== issue!.dueOn && patch({ dueOn: day ?? null }, { dueOn: day ?? null })"
            />
            <span v-else class="text-body-medium">{{ dates.formatDay(issue.dueOn) }}</span>
          </div>
          <div v-if="issue.canWrite || issue.milestone" class="flex flex-col gap-1">
            <span class="text-label-large text-medium-emphasis">{{ t('Milestone') }}</span>
            <pick-list
              v-if="issue.canWrite" :model-value="issue.milestone?.id ?? null"
              :items="[...(milestones ?? []), ...(issue.milestone && !milestones?.some(m => m.id === issue!.milestone!.id) ? [issue.milestone] : [])]"
              item-title="title" item-value="id" :placeholder="t('None')" :aria-label="t('Milestone')" density="compact" hide-details clearable
              @update:model-value="(id: number | null) => patch({ milestone: id }, { milestone: milestones?.find(m => m.id === id) ?? null })"
            />
            <nuxt-link v-else :to="{ path: repoPath(owner, name, 'issues'), query: { milestone: issue.milestone!.id, state: 'all' } }" class="text-body-medium text-primary no-underline">
              {{ issue.milestone!.title }}
            </nuxt-link>
          </div>

          <issue-time :issue="issue" :owner="owner" :name="name" @changed="refresh" />
        </aside>
      </div>
    </div>
  </div>
</template>
