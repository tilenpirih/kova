<script setup lang="ts">
import type { CommitCheck, CommitDetail, Repo } from '#shared/types/git'
import type { IssueComment } from '#shared/types/issues'
import { mdiFileTreeOutline } from '@mdi/js'

const props = defineProps<{ repo: Repo }>()

const route = useRoute()
const { owner, name } = props.repo

const { data: commit, error } = await useFetch<CommitDetail>(() => `/api/repos/${owner}/${name}/commit/${route.params.sha}`)
if (error.value)
  throw createError({ statusCode: error.value.statusCode, message: errorMessage(error.value), fatal: true })
useHead({ title: () => `${commit.value?.subject} · ${owner}/${name}` })
// What an outside CI said about it.
const { data: status, refresh: refreshStatus } = await useLiveFetch<{ checks: CommitCheck[] }>(() => `/api/repos/${owner}/${name}/statuses/${commit.value?.sha}`, { immediate: !!commit.value })
useRefreshWhile(refreshStatus, () => !!status.value?.checks.some(c => c.state === 'pending'))

// Comments on its lines: the gutter's "+" starts one.
const user = useUser()
const commentsApi = computed(() => `/api/repos/${owner}/${name}/commit/${commit.value?.sha}/comments`)
const { data: comments, refresh: refreshComments } = await useLiveFetch<IssueComment[]>(commentsApi, { immediate: !!commit.value, default: () => [] })
async function comment(at: { path: string, line: number, side: 'additions' | 'deletions', body: string }) {
  try {
    await $fetch(commentsApi.value, { method: 'POST', body: at })
    await refreshComments()
    return true
  }
  catch (e) {
    toast.error(e)
    return false
  }
}
async function remove(id: number) {
  if (!await confirmed({ title: t('Delete this comment?'), action: t('Delete') }))
    return
  await $fetch(`${commentsApi.value}/${id}`, { method: 'DELETE' }).catch(toast.error)
  await refreshComments()
}

const { diffStyle, chosen, narrow } = useDiffStyle()
</script>

<template>
  <div v-if="commit" class="flex flex-col">
    <header class="px-4 py-3 hairline-b flex flex-col gap-2 max-h-[40dvh] overflow-auto">
      <h1 class="text-title-large">
        {{ commit.subject }}
      </h1>
      <pre v-if="commit.body" class="font-body text-body-medium whitespace-pre-wrap m-0">{{ commit.body }}</pre>
      <commit-checks v-if="status?.checks.length" :checks="status.checks" />
      <div class="flex flex-wrap items-center gap-x-4 gap-y-2 text-body-small text-medium-emphasis">
        <i18n-t tag="span" keypath="{name} committed {when}">
          <template #name>
            <span class="font-500 text-high-emphasis">{{ commit.author }}</span>
          </template>
          <template #when>
            <span :title="fullDate(commit.date)">{{ timeAgo(commit.date) }}</span>
          </template>
        </i18n-t>
        <i18n-t v-for="p in commit.parents" :key="p" tag="span" keypath="parent {sha}">
          <template #sha>
            <nuxt-link :to="repoPath(owner, name, 'commit', p)" class="font-code text-primary">{{ p.slice(0, 7) }}</nuxt-link>
          </template>
        </i18n-t>
        <code class="font-code">{{ commit.sha }}</code>
        <signature-chip v-if="commit.signature" :signature="commit.signature" />
        <v-spacer />
        <v-btn-toggle v-if="!narrow" v-model="chosen" mandatory density="compact" variant="outlined" divided color="primary">
          <v-btn value="split" :text="t('Split')" size="small" />
          <v-btn value="unified" :text="t('Unified')" size="small" />
        </v-btn-toggle>
        <v-btn :to="repoPath(owner, name, 'tree', commit.sha)" :prepend-icon="mdiFileTreeOutline" size="small" variant="outlined" :text="t('Browse files')" />
      </div>
    </header>
    <commit-diff
      class="flex-1 min-h-0" :src="`/api/repos/${owner}/${name}/commit/${commit.sha}/patch`" :diff-style="diffStyle"
      :picture="(side, path) => pictureUrl(owner, name, side === 'after' ? commit!.sha : commit!.parents[0], path)" :threads="comments" :can-comment="!!user && !repo.archived" :on-comment="comment" @remove="remove"
    />
  </div>
</template>
