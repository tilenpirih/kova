<script setup lang="ts">
import type { CommitCheck, CommitDetail, CommitPlaces, Repo } from '#shared/types/git'
import type { IssueComment } from '#shared/types/issues'
import { mdiDotsVertical, mdiFileTreeOutline, mdiFruitCherries, mdiSourceBranch, mdiSourcePull, mdiTagOutline, mdiUndoVariant } from '@mdi/js'

const props = defineProps<{ repo: Repo }>()

const route = useRoute()
const { owner, name } = props.repo

const { data: commit, error } = await useFetch<CommitDetail>(() => `/api/repos/${owner}/${name}/commit/${route.params.sha}`)
if (error.value)
  throw createError({ statusCode: error.value.statusCode, message: errorMessage(error.value), fatal: true })
useHead({ title: () => `${commit.value?.subject} · ${owner}/${name}` })
usePreview(() => commit.value && { title: `${commit.value.subject} · ${owner}/${name}@${commit.value.sha.slice(0, 7)}`, description: excerpt(commit.value.body) })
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

const { diffStyle } = useDiffStyle()

// Where it is, asked once the page is there (git looks through the history for it).
const { data: places } = useFetch<CommitPlaces>(() => `/api/repos/${owner}/${name}/commit/${commit.value?.sha}/places`, { server: false, lazy: true })
const allPlaces = ref(false)
const namesOf = (names: string[]) => allPlaces.value ? names : names.slice(0, 1)

// Once more on another branch (cherry-pick), or taken out of one again (revert): a commit straight there, or a branch
// to open a pull request from.
const canWrite = computed(() => !!user.value && props.repo.access !== 'read' && !props.repo.archived && !props.repo.mirror && !!commit.value?.parents.length)
const apply = ref<{ sha: string, how: 'pick' | 'revert' }>()
const onto = ref('')
const applying = ref(false)
function start(how: 'pick' | 'revert') {
  const inIt = places.value?.branches ?? []
  const main = props.repo.defaultBranch ?? ''
  onto.value = (how === 'revert') === inIt.includes(main) ? main : (how === 'revert' ? inIt[0] : props.repo.branches.find(b => !inIt.includes(b))) ?? main
  apply.value = { sha: commit.value!.sha, how }
  applying.value = true
}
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
        <diff-options />
        <v-btn :to="repoPath(owner, name, 'tree', commit.sha)" :prepend-icon="mdiFileTreeOutline" size="small" variant="outlined" :text="t('Browse files')" />
        <v-menu v-if="canWrite" location="bottom end">
          <template #activator="{ props: menu }">
            <v-btn v-bind="menu" :icon="mdiDotsVertical" size="small" variant="text" :aria-label="t('More')" :title="t('More')" />
          </template>
          <v-list density="compact">
            <v-list-item :prepend-icon="mdiFruitCherries" :title="t('Cherry-pick…')" :subtitle="t('Make the same changes on another branch')" @click="start('pick')" />
            <v-list-item :prepend-icon="mdiUndoVariant" :title="t('Revert…')" :subtitle="t('Undo its changes with a new commit')" @click="start('revert')" />
          </v-list>
        </v-menu>
      </div>
      <!-- Its line is kept while git looks, so the diff below doesn't move. -->
      <div class="flex flex-wrap items-center gap-x-4 gap-y-1 min-h-5 text-body-small text-medium-emphasis">
        <template v-if="places">
          <nuxt-link v-if="places.pull" :to="repoPath(owner, name, 'pull', String(places.pull.number))" class="flex items-center gap-1 min-w-0 text-primary no-underline hover:underline">
            <v-icon :icon="mdiSourcePull" size="16" /><span class="truncate">{{ places.pull.title }} #{{ places.pull.number }}</span>
          </nuxt-link>
          <span v-if="places.branchCount" class="flex flex-wrap items-center gap-x-2" :title="t('Branches it\'s on')">
            <v-icon :icon="mdiSourceBranch" size="16" />
            <nuxt-link v-for="b in namesOf(places.branches)" :key="b" :to="repoPath(owner, name, 'commits', b)" class="text-inherit no-underline hover:underline">{{ b }}</nuxt-link>
            <button v-if="!allPlaces && places.branchCount > 1" type="button" class="p-0 border-0 bg-transparent font-inherit text-primary cursor-pointer hover:underline" :title="t('All of them')" @click="allPlaces = true">+{{ places.branchCount - 1 }}</button>
          </span>
          <span v-if="places.tagCount" class="flex flex-wrap items-center gap-x-2" :title="t('Tags it\'s in, the first one first')">
            <v-icon :icon="mdiTagOutline" size="16" />
            <nuxt-link v-for="tag in namesOf(places.tags)" :key="tag" :to="repoPath(owner, name, 'tree', tag)" class="text-inherit no-underline hover:underline">{{ tag }}</nuxt-link>
            <button v-if="!allPlaces && places.tagCount > 1" type="button" class="p-0 border-0 bg-transparent font-inherit text-primary cursor-pointer hover:underline" :title="t('All of them')" @click="allPlaces = true">+{{ places.tagCount - 1 }}</button>
          </span>
          <span v-if="!places.branchCount && !places.tagCount">{{ t('On no branch, and in no tag') }}</span>
        </template>
      </div>
    </header>
    <commit-dialog
      v-if="apply" :key="apply.how" v-model="applying" :repo="repo" :branch="onto" :apply="apply"
      :title="apply.how === 'pick' ? t('Cherry-pick {sha}', { sha: commit.sha.slice(0, 7) }) : t('Revert {sha}', { sha: commit.sha.slice(0, 7) })"
      @done="(to, isNew, made) => navigateTo(isNew ? comparePath(owner, name, onto, to) : repoPath(owner, name, 'commit', made))"
    >
      <p class="text-body-medium">
        {{ commit.subject }}
      </p>
      <v-autocomplete v-model="onto" :items="repo.branches" :label="apply.how === 'pick' ? t('Onto the branch') : t('On the branch')" :prepend-inner-icon="mdiSourceBranch" hide-details class="font-code" />
    </commit-dialog>
    <commit-diff
      class="flex-1 min-h-0" :src="`/api/repos/${owner}/${name}/commit/${commit.sha}/patch`" :diff-style="diffStyle"
      :picture="(side, path) => pictureUrl(owner, name, side === 'after' ? commit!.sha : commit!.parents[0], path)" :threads="comments" :can-comment="!!user && !repo.archived" :on-comment="comment" @remove="remove"
    />
  </div>
</template>
