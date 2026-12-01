<script setup lang="ts">
import type { NotificationItem } from '#shared/types/site'
import { mdiAlertCircleOutline, mdiBellOffOutline, mdiCheck, mdiCheckAll, mdiCheckCircleOutline, mdiEmailOpenOutline, mdiEmailOutline, mdiEyeOffOutline, mdiSourceCommit, mdiSourceMerge, mdiSourcePull, mdiSourceRepository } from '@mdi/js'

// Your notifications: issues, pull requests and commits you follow (yours, assigned, mentioned, commented on, or in a
// repo you watch) where something new happened. Opening one reads it.
definePageMeta({ middleware: 'auth' })
useHead({ title: 'Notifications' })
const dates = useDates()
// Unread, all, or what you follow (?view=all, ?view=subscriptions).
const route = useRoute()
const view = computed({
  get: () => String(route.query.view ?? 'unread'),
  set: v => navigateTo({ query: { view: v === 'unread' ? undefined : v } }, { replace: true }),
})
const showAll = computed(() => view.value === 'all')
const { data: items, refresh } = await useFetch<NotificationItem[]>('/api/notifications', { query: computed(() => showAll.value ? { all: '' } : {}), default: () => [] })
const { data: following, refresh: refreshFollowing } = useFetch('/api/me/subscriptions', { immediate: false, watch: false })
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

const REASONS: Record<string, string> = { mention: 'Mentioned', assigned: 'Assigned', author: 'Yours', participating: 'Participating', subscribed: 'Subscribed', watching: 'Watching' }
const DONE: Record<string, string> = {
  issue_opened: 'opened it',
  pull_opened: 'opened it',
  issue_closed: 'closed it',
  pull_closed: 'closed it',
  pull_merged: 'merged it',
  issue_reopened: 'reopened it',
  pull_reopened: 'reopened it',
  comment: 'commented',
  commit_comment: 'commented',
  review: 'reviewed it',
  assigned: 'assigned you',
}
function icon(n: NotificationItem) {
  if (!n.issue)
    return { icon: mdiSourceCommit, color: undefined }
  if (n.issue.state === 'merged')
    return { icon: mdiSourceMerge, color: 'tertiary' }
  if (n.issue.pull)
    return { icon: mdiSourcePull, color: n.issue.state === 'open' ? 'success' : 'error' }
  return n.issue.state === 'open' ? { icon: mdiAlertCircleOutline, color: 'success' } : { icon: mdiCheckCircleOutline, color: 'tertiary' }
}
const link = (n: NotificationItem) => n.issue ? repoPath(n.owner, n.repo, n.issue.pull ? 'pull' : 'issues', String(n.issue.number)) : repoPath(n.owner, n.repo, 'commit', n.commit!.sha)

async function mark(ids: number[] | undefined, read = true) {
  await $fetch('/api/notifications', { method: 'PATCH', body: { ids, read } }).catch(toast.error)
  await Promise.all([refresh(), refreshNuxtData('notifications-count')])
}
const unread = computed(() => items.value.filter(n => n.unread).length)
</script>

<template>
  <div class="page-container py-6 max-w-[56rem] flex flex-col gap-4">
    <div class="flex flex-wrap items-center gap-2">
      <h1 class="text-headline-small">
        Notifications
      </h1>
      <v-spacer />
      <v-btn-toggle v-model="view" mandatory density="compact" variant="outlined" divided color="primary">
        <v-btn value="unread" :text="`Unread${count?.unread ? ` ${count.unread}` : ''}`" size="small" />
        <v-btn value="all" text="All" size="small" />
        <v-btn value="subscriptions" text="Following" size="small" />
      </v-btn-toggle>
      <v-btn v-if="view !== 'subscriptions'" :prepend-icon="mdiCheckAll" variant="text" :disabled="!unread" text="Mark all read" @click="mark(undefined)" />
    </div>
    <template v-if="view === 'subscriptions'">
      <template v-if="following">
        <h2 class="text-title-medium">
          Repositories you watch
        </h2>
        <v-card v-if="following.repos.length" variant="outlined" class="border-outline-variant">
          <v-list class="py-0">
            <div v-for="r in following.repos" :key="`${r.owner}/${r.name}`" class="flex items-center hairline-b">
              <v-list-item :to="repoPath(r.owner, r.name)" :prepend-icon="mdiSourceRepository" :title="`${r.owner}/${r.name}`" class="flex-1 min-w-0" />
              <v-btn variant="text" size="small" class="mx-2" text="Unwatch" @click="unwatch(r.owner, r.name)" />
            </div>
          </v-list>
        </v-card>
        <p v-else class="text-body-medium text-medium-emphasis">
          None: watch one with the eye beside its star.
        </p>
        <h2 class="text-title-medium">
          Open issues and pull requests you follow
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
                :icon="mdiEyeOffOutline" variant="text" size="small" class="mx-2 shrink-0" aria-label="Unsubscribe" title="Unsubscribe: only mentions and assignments reach you"
                @click="mute(i.owner, i.repo, i.number)"
              />
            </div>
          </v-list>
        </v-card>
        <p v-else class="text-body-medium text-medium-emphasis">
          None open.
        </p>
      </template>
    </template>
    <v-card v-else-if="items.length" variant="outlined" class="border-outline-variant">
      <v-list class="py-0">
        <!-- The row links to the issue; the read button sits beside it, not inside the link. -->
        <div v-for="n in items" :key="n.id" class="flex items-center hairline-b" :class="{ 'bg-surface-container-low': n.unread }">
          <v-list-item :to="link(n)" class="flex-1 min-w-0 py-2" @click="n.unread = false">
            <template #prepend>
              <v-icon v-bind="icon(n)" class="mr-1" />
            </template>
            <div class="text-body-small text-medium-emphasis">
              {{ n.owner }}/{{ n.repo }} {{ n.issue ? `#${n.issue.number}` : n.commit!.sha.slice(0, 7) }}
            </div>
            <div class="title text-body-large" :class="n.unread ? 'font-600' : 'text-medium-emphasis'">
              {{ n.issue?.title ?? n.commit!.subject }}
            </div>
            <div class="text-body-small text-medium-emphasis">
              <template v-if="n.last">
                {{ n.last.actor ?? 'Someone' }} {{ DONE[n.last.kind] ?? n.last.kind }} ·
              </template>
              <span :title="dates.datetime(n.updatedAt)">{{ dates.ago(n.updatedAt) }}</span>
            </div>
          </v-list-item>
          <v-chip size="small" variant="tonal" :text="REASONS[n.reason] ?? n.reason" class="hidden sm:flex shrink-0" />
          <v-btn
            :icon="n.unread ? mdiCheck : mdiEmailOutline" variant="text" size="small" class="mx-2 shrink-0"
            :aria-label="n.unread ? 'Mark read' : 'Mark unread'" :title="n.unread ? 'Mark read' : 'Mark unread'" @click="mark([n.id], n.unread)"
          />
        </div>
      </v-list>
    </v-card>
    <v-empty-state
      v-else :icon="showAll ? mdiBellOffOutline : mdiEmailOpenOutline" :headline="showAll ? 'No notifications yet' : 'All caught up'"
      text="You hear about issues, pull requests and commits that are yours, assigned to you, mention you or have your comments, and everything in repositories you watch."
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
</style>
