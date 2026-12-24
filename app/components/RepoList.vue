<script setup lang="ts">
import type { RepoSummary } from '#shared/types/git'

// Repositories, a plain link each (see IssueRow): thirty v-list-items were most of these pages' render.
defineProps<{ repos: RepoSummary[], hideOwner?: boolean }>()
</script>

<template>
  <div class="hairline rounded overflow-hidden" @click="followLink">
    <a v-for="r in repos" :key="`${r.owner}/${r.name}`" :href="repoPath(r.owner, r.name)" class="repo-row row-link hairline-b flex items-start gap-4 px-4 py-2.5">
      <span class="i-mdiSourceRepository size-5 mt-0.5 shrink-0 text-medium-emphasis" />
      <span class="flex-1 min-w-0">
        <span class="flex items-center gap-2 min-w-0">
          <span class="text-title-small truncate">{{ hideOwner ? r.name : `${r.owner}/${r.name}` }}</span>
          <span v-if="r.private" class="i-mdiLockOutline size-3.5 shrink-0 text-medium-emphasis" role="img" :aria-label="t('Private')" :title="t('Private')" />
          <span v-if="r.archived" class="tag text-label-small text-warning shrink-0">{{ t('Archived') }}</span>
        </span>
        <span v-if="r.description" class="block truncate text-body-medium text-medium-emphasis">{{ r.description }}</span>
        <span v-if="r.topics.length" class="flex flex-wrap gap-1 mt-1">
          <span v-for="topic in r.topics" :key="topic" class="tag text-label-small text-primary">{{ topic }}</span>
        </span>
        <!-- Phones: the date under the description, not beside the name. -->
        <span class="sm:hidden text-label-small text-medium-emphasis" :title="fullDate(r.updatedAt)">{{ t('Updated {updatedAt}', { updatedAt: timeAgo(r.updatedAt) }) }}</span>
      </span>
      <span class="flex items-center gap-4 shrink-0 self-center text-body-small text-medium-emphasis">
        <span v-if="r.stars" class="flex items-center gap-1" :title="t('{stars} stars', { stars: r.stars })"><span class="i-mdiStarOutline size-4" />{{ r.stars }}</span>
        <span class="hidden sm:inline whitespace-nowrap" :title="fullDate(r.updatedAt)">{{ t('Updated {updatedAt}', { updatedAt: timeAgo(r.updatedAt) }) }}</span>
      </span>
    </a>
  </div>
</template>

<style scoped>
.tag {
  background: color-mix(in srgb, currentColor 12%, transparent);
  border-radius: 999px;
  padding: 0.1em 0.7em;
}
</style>
