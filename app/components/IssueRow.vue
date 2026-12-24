<script setup lang="ts">
import type { IssueSummary } from '#shared/types/issues'

// One issue or pull request in a list: a repo's, or yours across repos (`showRepo`), which names its repo. A plain link
// with icons in CSS: 50 of them as v-list-items were most of the page's render. The list follows it (followLink).
const props = defineProps<{ issue: IssueSummary, showRepo?: boolean }>()

const look = computed(() => {
  const { pull, state } = props.issue
  if (!pull)
    return state === 'open' ? { icon: 'i-mdiAlertCircleOutline text-success', label: t('Open') } : { icon: 'i-mdiCheckCircleOutline text-tertiary', label: t('Closed') }
  if (pull.mergedAt)
    return { icon: 'i-mdiSourceMerge text-tertiary', label: t('Merged') }
  if (state === 'closed')
    return { icon: 'i-mdiCloseCircleOutline text-error', label: t('Closed') }
  return pull.draft ? { icon: 'i-mdiSourcePull text-medium-emphasis', label: t('Draft') } : { icon: 'i-mdiSourcePull text-success', label: t('Open') }
})
const CHECKS = {
  success: { icon: 'i-mdiCheckCircle text-success', label: t('Checks passed') },
  pending: { icon: 'i-mdiProgressClock text-warning', label: t('Checks running') },
  failure: { icon: 'i-mdiCloseCircle text-error', label: t('Checks failed') },
  error: { icon: 'i-mdiAlertCircle text-error', label: t('Checks errored') },
}
const REVIEWS = { approved: t('Approved'), changes_requested: t('Changes requested'), waiting: t('Waiting for review') }
const when = computed(() => {
  const { pull, closedAt, createdAt, author } = props.issue
  const name = author ?? t('someone')
  if (pull?.mergedAt)
    return t('by {name}, merged {when}', { name, when: timeAgo(pull.mergedAt) })
  return closedAt ? t('by {name}, closed {when}', { name, when: timeAgo(closedAt) }) : t('opened {when} by {name}', { name, when: timeAgo(createdAt) })
})
</script>

<template>
  <a :href="repoPath(issue.owner, issue.repo, issue.pull ? 'pull' : 'issues', String(issue.number))" class="issue-row hairline-b flex items-start gap-3 px-4 py-2.5 no-underline text-on-surface">
    <span class="size-5 mt-0.5 shrink-0" :class="look.icon" role="img" :aria-label="look.label" :title="look.label" />
    <span class="flex-1 min-w-0">
      <span class="flex flex-wrap items-center gap-x-2 gap-y-1">
        <span class="text-title-small min-w-0 break-words">{{ issue.title }}</span>
        <span v-if="issue.check" class="size-4" :class="CHECKS[issue.check].icon" role="img" :aria-label="CHECKS[issue.check].label" :title="CHECKS[issue.check].label" />
        <span v-if="issue.confidential" class="i-mdiLockOutline size-3.5 text-warning" role="img" :aria-label="t('Confidential')" :title="t('Confidential')" />
        <span v-if="issue.pull?.draft && issue.state === 'open'" class="draft text-label-small text-medium-emphasis">{{ t('Draft') }}</span>
        <issue-label v-for="l in issue.labels" :key="l.id" :name="l.name" :color="l.color" size="small" />
      </span>
      <span class="block text-body-small text-medium-emphasis mt-1 break-words">
        <template v-if="showRepo">{{ issue.owner }}/{{ issue.repo }}</template>#{{ issue.number }} {{ when }}
        <template v-if="issue.pull"> · <span class="font-code">{{ pullHead(issue.pull) }} → {{ issue.pull.base }}</span></template>
        <template v-if="issue.milestone"> · {{ issue.milestone.title }}</template>
        <template v-if="issue.review"> · <span :class="{ 'text-success': issue.review === 'approved', 'text-error': issue.review === 'changes_requested' }">{{ REVIEWS[issue.review] }}</span></template>
      </span>
    </span>
    <span class="flex items-center gap-3 shrink-0 self-center text-body-small text-medium-emphasis">
      <span v-if="issue.spentSeconds" class="hidden sm:flex items-center gap-1" :title="t('Time tracked')"><span class="i-mdiTimerOutline size-4" />{{ formatDuration(issue.spentSeconds) }}</span>
      <avatar-stack :names="issue.assignees" />
      <span v-if="issue.comments" class="hidden sm:flex items-center gap-1" :title="t('Comments')"><span class="i-mdiCommentOutline size-4" />{{ issue.comments }}</span>
    </span>
  </a>
</template>

<style scoped>
.issue-row:hover {
  background: rgba(var(--v-theme-on-surface), var(--v-hover-opacity));
}
.issue-row:focus-visible {
  outline: 2px solid rgb(var(--v-theme-primary));
  outline-offset: -2px;
}
.issue-row:last-child {
  border-bottom: 0;
}
.draft {
  border: 1px solid rgba(var(--v-border-color), var(--v-border-opacity));
  border-radius: 999px;
  padding: 0 0.6em;
}
</style>
