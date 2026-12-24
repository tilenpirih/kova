<script setup lang="ts">
import type { NotificationItem } from '#shared/types/site'
import { mdiAlertCircleOutline, mdiBellOffOutline, mdiCheckAll, mdiEmailOpenOutline, mdiEyeOffOutline, mdiSourcePull, mdiSourceRepository } from '@mdi/js'

// Your notifications: issues, pull requests and commits you follow (yours, assigned, mentioned, commented on, or in a
// repo you watch) where something new happened. Opening one reads it.
definePageMeta({ middleware: 'auth' })
useHead({ title: t('Notifications') })
const dates = useDates()
// Unread, all, or what you follow (?view=all, ?view=subscriptions).
const route = useRoute()
const view = computed({
  get: () => String(route.query.view ?? 'unread'),
  set: v => navigateTo({ query: { view: v === 'unread' ? undefined : v } }, { replace: true }),
})
const showAll = computed(() => view.value === 'all')
const { data: items, refresh } = await useLiveFetch<NotificationItem[]>('/api/notifications', { query: computed(() => showAll.value ? { all: '' } : {}), default: () => [] })
const { data: following, refresh: refreshFollowing } = useLiveFetch('/api/me/subscriptions', { immediate: false, watch: false })
watch(view, v => v === 'subscriptions' && refreshFollowing(), { immediate: true })
async function unwatch(owner: string, repo: string) {
  await $fetch(`/api/repos/${owner}/${repo}/watch`, { method: 'DELETE' }).catch(toast.error)
  await refreshFollowing()
}
async function mute(owner: string, repo: string, number: number) {
  await $fetch(`/api/repos/${owner}/${repo}/issues/${number}/subscription`, { method: 'PUT', body: { subscribed: false } }).catch(toast.error)
  await refreshFollowing()
}
const { data: count } = useNuxtData<{ unread: number }>('notifications-count')

const REASONS: Record<string, string> = { mention: t('Mentioned'), assigned: t('Assigned'), review_requested: t('Review'), ci: t('CI'), author: t('Yours'), participating: t('Participating'), subscribed: t('Subscribed'), watching: t('Watching') }
const DONE: Record<string, string> = {
  issue_opened: t('opened it'),
  pull_opened: t('opened it'),
  issue_closed: t('closed it'),
  pull_closed: t('closed it'),
  pull_merged: t('merged it'),
  issue_reopened: t('reopened it'),
  pull_reopened: t('reopened it'),
  comment: t('commented'),
  commit_comment: t('commented'),
  review: t('reviewed it'),
  assigned: t('assigned you'),
  review_requested: t('asked for your review'),
}
function icon(n: NotificationItem) {
  if (!n.issue)
    return 'i-mdiSourceCommit'
  if (n.issue.state === 'merged')
    return 'i-mdiSourceMerge text-tertiary'
  if (n.issue.pull)
    return n.issue.state === 'open' ? 'i-mdiSourcePull text-success' : 'i-mdiSourcePull text-error'
  return n.issue.state === 'open' ? 'i-mdiAlertCircleOutline text-success' : 'i-mdiCheckCircleOutline text-tertiary'
}
// To the comment it's about, when it is about one.
function link(n: NotificationItem) {
  return n.issue
    ? `${repoPath(n.owner, n.repo, n.issue.pull ? 'pull' : 'issues', String(n.issue.number))}${n.last?.comment ? `#comment-${n.last.comment}` : ''}`
    : n.last?.run ? repoPath(n.owner, n.repo, 'actions', 'runs', String(n.last.run)) : repoPath(n.owner, n.repo, 'commit', n.commit!.sha)
}

async function mark(ids: number[] | undefined, read = true) {
  await $fetch('/api/notifications', { method: 'PATCH', body: { ids, read } }).catch(toast.error)
  await Promise.all([refresh(), refreshNuxtData('notifications-count')])
}
const unread = computed(() => items.value.filter(n => n.unread).length)
</script>

<template>
  <div class="page-container py-6 flex flex-col gap-4">
    <div class="flex flex-wrap items-center gap-2">
      <h1 class="text-headline-small">
        {{ t('Notifications') }}
      </h1>
      <v-spacer />
      <v-btn-toggle v-model="view" mandatory density="compact" variant="outlined" divided color="primary">
        <v-btn value="unread" :text="count?.unread ? t('Unread {count}', { count: count.unread }) : t('Unread')" size="small" />
        <v-btn value="all" :text="t('All')" size="small" />
        <v-btn value="subscriptions" :text="t('Following')" size="small" />
      </v-btn-toggle>
      <v-btn v-if="view !== 'subscriptions'" :prepend-icon="mdiCheckAll" variant="text" :disabled="!unread" :text="t('Mark all read')" @click="mark(undefined)" />
    </div>
    <template v-if="view === 'subscriptions'">
      <template v-if="following">
        <h2 class="text-title-medium">
          {{ t('Repositories you watch') }}
        </h2>
        <v-card v-if="following.repos.length" variant="outlined" class="border-outline-variant">
          <v-list class="py-0">
            <div v-for="r in following.repos" :key="`${r.owner}/${r.name}`" class="flex items-center hairline-b">
              <v-list-item :to="repoPath(r.owner, r.name)" :prepend-icon="mdiSourceRepository" :title="`${r.owner}/${r.name}`" class="flex-1 min-w-0" />
              <v-btn variant="text" size="small" class="mx-2" :text="t('Unwatch')" @click="unwatch(r.owner, r.name)" />
            </div>
          </v-list>
        </v-card>
        <p v-else class="text-body-medium text-medium-emphasis">
          {{ t('None: watch one with the eye beside its star.') }}
        </p>
        <h2 class="text-title-medium">
          {{ t('Open issues and pull requests you follow') }}
        </h2>
        <v-card v-if="following.issues.length" variant="outlined" class="border-outline-variant">
          <v-list class="py-0">
            <div v-for="i in following.issues" :key="`${i.owner}/${i.repo}#${i.number}`" class="flex items-center hairline-b">
              <v-list-item :to="repoPath(i.owner, i.repo, i.pull ? 'pull' : 'issues', String(i.number))" class="flex-1 min-w-0 py-2">
                <template #prepend>
                  <v-icon :icon="i.pull ? mdiSourcePull : mdiAlertCircleOutline" color="success" class="mr-1" />
                </template>
                <div class="text-body-small text-medium-emphasis">
                  {{ i.owner }}/{{ i.repo }} #{{ i.number }}
                </div>
                <div class="title text-body-large">
                  {{ i.title }}
                </div>
              </v-list-item>
              <v-btn
                :icon="mdiEyeOffOutline" variant="text" size="small" class="mx-2 shrink-0" :aria-label="t('Unsubscribe')" :title="t('Unsubscribe: only mentions and assignments reach you')"
                @click="mute(i.owner, i.repo, i.number)"
              />
            </div>
          </v-list>
        </v-card>
        <p v-else class="text-body-medium text-medium-emphasis">
          {{ t('None open.') }}
        </p>
      </template>
    </template>
    <!-- Plain rows (see IssueRow). Each links to its issue; the read button sits beside the link, not in it. -->
    <div v-else-if="items.length" class="hairline rounded overflow-hidden" @click="followLink">
      <div v-for="n in items" :key="n.id" class="flex items-center hairline-b" :class="{ 'bg-surface-container-low': n.unread }">
        <a :href="link(n)" class="row-link flex-1 min-w-0 flex items-center gap-4 px-4 py-2" @click="n.unread = false">
          <span class="size-6 shrink-0" :class="icon(n)" />
          <span class="flex-1 min-w-0">
            <span class="block text-body-small text-medium-emphasis break-words">
              {{ n.owner }}/{{ n.repo }} {{ n.issue ? `#${n.issue.number}` : n.commit!.sha.slice(0, 7) }}
            </span>
            <span class="title text-body-large" :class="n.unread ? 'font-600' : 'text-medium-emphasis'">
              {{ n.issue?.title ?? n.commit!.subject }}
            </span>
            <span class="block text-body-small text-medium-emphasis">
              <template v-if="n.last">
                <span v-if="n.last.kind === 'ci_failed'" class="text-error">{{ t('CI failed') }}</span><template v-else>
                  {{ n.last.actor ?? t('Someone') }} {{ DONE[n.last.kind] ?? n.last.kind }}
                </template> ·
              </template>
              <span :title="dates.datetime(n.updatedAt)">{{ dates.ago(n.updatedAt) }}</span>
            </span>
          </span>
        </a>
        <span class="reason hidden sm:block shrink-0 text-label-medium">{{ REASONS[n.reason] ?? n.reason }}</span>
        <button
          type="button" class="read mx-2 shrink-0" :aria-label="n.unread ? t('Mark read') : t('Mark unread')" :title="n.unread ? t('Mark read') : t('Mark unread')"
          @click="mark([n.id], n.unread)"
        >
          <span class="size-5" :class="n.unread ? 'i-mdiCheck' : 'i-mdiEmailOutline'" />
        </button>
      </div>
    </div>
    <v-empty-state
      v-else :icon="showAll ? mdiBellOffOutline : mdiEmailOpenOutline" :headline="showAll ? t('No notifications yet') : t('All caught up')"
      :text="t('You hear about issues, pull requests and commits that are yours, assigned to you, mention you or have your comments, and everything in repositories you watch.')"
    />
  </div>
</template>

<style scoped>
.title {
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}
.reason {
  background: rgba(var(--v-theme-on-surface), 0.1);
  border-radius: 999px;
  padding: 0.25em 0.9em;
}
.read {
  display: grid;
  place-items: center;
  width: 40px;
  height: 40px;
  border: 0;
  border-radius: 999px;
  background: none;
  color: inherit;
  cursor: pointer;
}
.read:hover {
  background: rgba(var(--v-theme-on-surface), var(--v-hover-opacity));
}
</style>
