<script setup lang="ts">
import type { IssueSummary } from '#shared/types/issues'
import { mdiAlertCircleOutline, mdiCheckCircleOutline, mdiCommentOutline, mdiTimerOutline } from '@mdi/js'

// One issue in a list: a repo's (`repo` off), or yours across repos, which names its repo.
defineProps<{ issue: IssueSummary, showRepo?: boolean }>()
</script>

<template>
  <v-list-item :to="repoPath(issue.owner, issue.repo, 'issues', String(issue.number))" class="hairline-b py-2">
    <template #prepend>
      <v-icon :icon="issue.state === 'open' ? mdiAlertCircleOutline : mdiCheckCircleOutline" :color="issue.state === 'open' ? 'success' : 'tertiary'" />
    </template>
    <div class="flex flex-wrap items-center gap-2">
      <span class="text-title-small">{{ issue.title }}</span>
      <issue-label v-for="l in issue.labels" :key="l.id" :name="l.name" :color="l.color" size="small" />
    </div>
    <div class="text-body-small text-medium-emphasis mt-1">
      <template v-if="showRepo">
        {{ issue.owner }}/{{ issue.repo }}
      </template>#{{ issue.number }} opened {{ timeAgo(issue.createdAt) }} by {{ issue.author ?? 'someone' }}
      <template v-if="issue.milestone">
        · {{ issue.milestone.title }}
      </template>
    </div>
    <template #append>
      <div class="flex items-center gap-3 text-body-small text-medium-emphasis">
        <span v-if="issue.spentSeconds" class="hidden sm:flex items-center gap-1" title="Time tracked"><v-icon :icon="mdiTimerOutline" size="16" />{{ formatDuration(issue.spentSeconds) }}</span>
        <avatar-stack :names="issue.assignees" />
        <span v-if="issue.comments" class="hidden sm:flex items-center gap-1"><v-icon :icon="mdiCommentOutline" size="16" />{{ issue.comments }}</span>
      </div>
    </template>
  </v-list-item>
</template>
