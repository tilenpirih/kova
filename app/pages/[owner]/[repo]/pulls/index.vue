<script setup lang="ts">
import type { Repo } from '#shared/types/git'
import { mdiPlus } from '@mdi/js'

const props = defineProps<{ repo: Repo }>()

const user = useUser()
useHead({ title: () => `${t('Pull requests')} · ${props.repo.owner}/${props.repo.name}` })
</script>

<template>
  <div class="overflow-auto">
    <pushed-branches :repo="repo" class="page-container pt-6 pb-0" />
    <issue-list :repo="repo" kind="pulls">
      <template #actions>
        <v-btn v-if="user && repo.branches.length" :to="repoPath(repo.owner, repo.name, 'compare')" :prepend-icon="mdiPlus" color="primary" :text="t('New pull request')" />
      </template>
      <template #empty>
        {{ repo.branches.length > 1 ? t('Push a branch, then open a pull request to merge it.') : t('Push a second branch to open a pull request from it.') }}
      </template>
    </issue-list>
  </div>
</template>
