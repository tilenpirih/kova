<script setup lang="ts">
import type { CodeSearch, Repo } from '#shared/types/git'
import { mdiFileSearchOutline, mdiMagnify } from '@mdi/js'

const props = defineProps<{ repo: Repo }>()

// /owner/repo/search?q=…&ref=…: lines of code with the text, at a branch, tag or commit (the default branch).
const { owner, name } = props.repo
const route = useRoute()
const q = computed(() => String(route.query.q ?? ''))
const at = computed(() => String(route.query.ref ?? '') || props.repo.defaultBranch || '')
useHead({ title: () => `${q.value ? `${q.value} · ` : ''}${t('Search')} · ${owner}/${name}` })

const typed = ref(q.value)
watch(q, value => typed.value = value)
const { data, status } = await useFetch<CodeSearch>(`/api/repos/${owner}/${name}/search`, { query: { q, ref: at }, immediate: Boolean(at.value) })
const search = () => navigateTo({ query: { ...route.query, q: typed.value.trim() || undefined } })
</script>

<template>
  <div class="overflow-auto">
    <div class="page-container py-6 flex flex-col gap-3">
      <form class="flex flex-wrap gap-2" role="search" @submit.prevent="search">
        <v-text-field
          v-model="typed" :prepend-inner-icon="mdiMagnify" data-search :placeholder="t('Search the code')" density="compact" hide-details autofocus
          class="flex-1 min-w-56" :aria-label="t('Search the code')"
        />
        <ref-select
          v-if="repo.defaultBranch" :repo="repo" :current="data?.ref ?? at" class="w-full sm:w-56 sm:flex-none"
          @change="r => navigateTo({ query: { ...route.query, ref: r } })"
        />
      </form>
      <v-progress-linear v-if="status === 'pending'" indeterminate />
      <template v-if="data?.files.length">
        <p class="text-body-medium text-medium-emphasis">
          {{ data.truncated ? t('The first {count} file in {ref} | The first {count} files in {ref}', { count: data.files.length, ref: data.ref }, data.files.length) : t('{count} file in {ref} | {count} files in {ref}', { count: data.files.length, ref: data.ref }, data.files.length) }}
        </p>
        <code-matches :owner="owner" :name="name" :at="data.ref" :files="data.files" :q="q" />
      </template>
      <v-empty-state
        v-else-if="status !== 'pending'" :icon="mdiFileSearchOutline"
        :headline="!repo.defaultBranch ? t('This repository is empty') : q.length >= 2 ? t('No file on {ref} contains “{text}”', { ref: data?.ref ?? at, text: q }) : t('Search the code')"
        :text="repo.defaultBranch ? q.length < 2 ? t('Type two characters or more. Any case matches. Add path:server/ or path:*.ts to look only there.') : t('It looks for the text as typed, in any case. Another branch may have it.') : undefined"
      />
    </div>
  </div>
</template>
