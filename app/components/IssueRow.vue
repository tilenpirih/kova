<script setup lang="ts">
import type { IssueSummary } from '#shared/types/issues'
import { mdiAlertCircleOutline, mdiCheckCircleOutline, mdiCloseCircleOutline, mdiCommentOutline, mdiLockOutline, mdiSourceMerge, mdiSourcePull, mdiTimerOutline } from '@mdi/js'

// One issue or pull request in a list: a repo's, or yours across repos (`showRepo`), which names its repo.
const props = defineProps<{ issue: IssueSummary, showRepo?: boolean }>()
const { t } = useI18n({ useScope: 'local' })
const { t: tg } = useI18n({ useScope: 'global' })

const look = computed(() => {
  const { pull, state } = props.issue
  if (!pull)
    return state === 'open' ? { icon: mdiAlertCircleOutline, color: 'success' } : { icon: mdiCheckCircleOutline, color: 'tertiary' }
  if (pull.mergedAt)
    return { icon: mdiSourceMerge, color: 'tertiary' }
  return state === 'open' ? { icon: mdiSourcePull, color: pull.draft ? undefined : 'success' } : { icon: mdiCloseCircleOutline, color: 'error' }
})
</script>

<template>
  <v-list-item :to="repoPath(issue.owner, issue.repo, issue.pull ? 'pull' : 'issues', String(issue.number))" class="hairline-b py-2">
    <template #prepend>
      <v-icon :icon="look.icon" :color="look.color" />
    </template>
    <div class="flex flex-wrap items-center gap-2">
      <span class="text-title-small">{{ issue.title }}</span>
      <v-icon v-if="issue.confidential" :icon="mdiLockOutline" size="14" color="warning" :aria-label="tg('Confidential')" :title="tg('Confidential')" />
      <v-chip v-if="issue.pull?.draft && issue.state === 'open'" size="x-small" variant="outlined" :text="tg('Draft')" />
      <issue-label v-for="l in issue.labels" :key="l.id" :name="l.name" :color="l.color" size="small" />
    </div>
    <div class="text-body-small text-medium-emphasis mt-1">
      <template v-if="showRepo">
        {{ issue.owner }}/{{ issue.repo }}
      </template>#{{ issue.number }} {{ issue.pull?.mergedAt ? t('merged {when} by {name}', { when: timeAgo(issue.pull.mergedAt), name: issue.author ?? t('someone') }) : t('opened {when} by {name}', { when: timeAgo(issue.createdAt), name: issue.author ?? t('someone') }) }}
      <template v-if="issue.pull">
        · <span class="font-code">{{ pullHead(issue.pull) }} → {{ issue.pull.base }}</span>
      </template>
      <template v-if="issue.milestone">
        · {{ issue.milestone.title }}
      </template>
    </div>
    <template #append>
      <div class="flex items-center gap-3 text-body-small text-medium-emphasis">
        <span v-if="issue.spentSeconds" class="hidden sm:flex items-center gap-1" :title="t('Time tracked')"><v-icon :icon="mdiTimerOutline" size="16" />{{ formatDuration(issue.spentSeconds) }}</span>
        <avatar-stack :names="issue.assignees" />
        <span v-if="issue.comments" class="hidden sm:flex items-center gap-1"><v-icon :icon="mdiCommentOutline" size="16" />{{ issue.comments }}</span>
      </div>
    </template>
  </v-list-item>
</template>

<i18n lang="json">
{
  "en": {
    "Time tracked": "Time tracked",
    "merged {when} by {name}": "merged {when} by {name}",
    "opened {when} by {name}": "opened {when} by {name}",
    "someone": "someone"
  },
  "sl": {
    "Time tracked": "Beleženi čas",
    "merged {when} by {name}": "združil/-a {name} {when}",
    "opened {when} by {name}": "odprl/-a {name} {when}",
    "someone": "nekdo"
  }
}
</i18n>
