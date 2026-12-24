<script setup lang="ts">
import type { Repo } from '#shared/types/git'
import { mdiPlus } from '@mdi/js'

const props = defineProps<{ repo: Repo }>()

const user = useUser()
useHead({ title: () => `${t('Issues')} · ${props.repo.owner}/${props.repo.name}` })
</script>

<template>
  <div class="overflow-auto">
    <issue-list :repo="repo" kind="issues">
      <template #actions>
        <v-btn v-if="user" :to="repoPath(repo.owner, repo.name, 'issues', 'new')" :prepend-icon="mdiPlus" color="primary" :text="t('New issue')" />
      </template>
      <template v-if="user" #empty>
        {{ t('Report a bug, or write down something to do.') }}
      </template>
    </issue-list>
  </div>
</template>
