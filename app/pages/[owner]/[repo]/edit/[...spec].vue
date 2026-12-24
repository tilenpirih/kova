<script setup lang="ts">
import type { Repo, RepoView } from '#shared/types/git'
import { mdiSourceBranch, mdiSourceCommit } from '@mdi/js'

const props = defineProps<{ repo: Repo }>()

// /owner/repo/edit/<branch>/<path>: a file edited (or renamed) in the browser; with ?new, a new file in that folder.
// Signed in with write access: what's typed here can only be committed by someone who can push.
definePageMeta({ middleware: 'auth' })
if (props.repo.access === 'read' || props.repo.archived)
  throw createError({ statusCode: 404, message: t('Not found'), fatal: true })
const { owner, name } = props.repo
const api = `/api/repos/${owner}/${name}`
const route = useRoute()
const creating = 'new' in route.query
const { data: view, error } = await useFetch<RepoView>(`${api}/view`, { query: { spec: [route.params.spec].flat().join('/') } })
const branch = computed(() => view.value && props.repo.branches.includes(view.value.ref) ? view.value.ref : null)
useHead({ title: () => `${creating ? t('New file') : t('Editing {path}', { path: view.value?.path })} · ${owner}/${name}` })

const original = view.value?.path ?? ''
const path = ref(creating ? (original ? `${original}/` : '') : original)
const text = ref(creating ? '' : view.value?.blob?.content ?? '')
const fileName = computed(() => path.value.split('/').at(-1) ?? '')
const editable = computed(() => creating ? view.value?.type === 'tree' : view.value?.blob?.content != null && !view.value.blob.fixed)

const whyNot = computed(() => ({
  lfs: t('Git LFS keeps this file: change it in a clone and push.'),
  encoding: t('This file isn\'t in UTF-8: change it in your editor, which knows its encoding, and push.'),
  other: t('This file is binary or too big to edit here.'),
})[view.value?.blob?.fixed ?? 'other'])

const dialog = ref(false)
const defaultMessage = computed(() => creating ? t('Create {name}', { name: fileName.value }) : path.value !== original ? t('Rename {from} to {to}', { from: original, to: path.value }) : t('Update {name}', { name: fileName.value }))
function changes() {
  return creating || path.value === original
    ? [{ path: path.value, content: text.value }]
    : [{ path: path.value, content: text.value }, { path: original, content: null }]
}
const dirty = computed(() => text.value !== (creating ? '' : view.value?.blob?.content ?? '') || (!creating && path.value !== original))
const saved = useUnsaved(() => dirty.value)
function done(to: string, isNew: boolean) {
  saved()
  return navigateTo(isNew ? comparePath(owner, name, branch.value!, to) : repoPath(owner, name, 'blob', to, path.value))
}
// Markdown as it will show.
const markdown = computed(() => /\.(?:md|markdown|mdown)$/i.test(fileName.value))
const showing = ref<'text' | 'preview'>('text')
const preview = ref<string>()
watch(showing, async now => {
  preview.value = undefined
  if (now === 'text')
    return
  const { html } = await $fetch<{ html: string }>(`${api}/markdown`, { method: 'POST', body: { text: text.value, file: path.value, ref: branch.value } }).catch(e => {
    toast.error(e)
    return { html: '' }
  })
  preview.value = html
})
watch(markdown, is => is || (showing.value = 'text'))
const back = () => navigateTo(repoPath(owner, name, creating ? 'tree' : 'blob', view.value?.ref, original))
</script>

<template>
  <div class="flex flex-col">
    <v-alert v-if="error" type="warning" variant="tonal" class="m-4 flex-none" :text="errorMessage(error)" />
    <v-alert v-else-if="!branch" type="info" variant="tonal" class="m-4 flex-none" :text="t('Only a branch can be edited: switch to one first.')" />
    <v-alert v-else-if="!editable" type="info" variant="tonal" class="m-4 flex-none" :text="whyNot" />
    <template v-else>
      <div class="flex flex-wrap items-center gap-2 px-4 py-2 hairline-b">
        <v-chip :prepend-icon="mdiSourceBranch" variant="outlined" size="small" :text="branch" />
        <v-text-field
          v-model="path" density="compact" hide-details class="font-code min-w-60 flex-1 max-w-[40rem]" :aria-label="t('File path')"
          :placeholder="creating ? t('Name the file; a / makes folders') : undefined" :autofocus="creating"
        />
        <v-btn-toggle v-if="markdown" v-model="showing" mandatory density="compact" variant="outlined" divided color="primary">
          <v-btn value="text" :text="t('Write')" size="small" />
          <v-btn value="preview" :text="t('Preview')" size="small" />
        </v-btn-toggle>
        <v-spacer />
        <v-btn variant="text" :text="t('Cancel')" @click="back" />
        <v-btn color="primary" :prepend-icon="mdiSourceCommit" :disabled="!fileName || !dirty" :text="t('Commit changes…')" @click="dialog = true" />
      </div>
      <code-editor v-show="showing === 'text'" :key="fileName.split('.').at(-1)" v-model="text" :name="fileName" class="flex-1 min-h-0" />
      <div v-if="showing === 'preview'" class="flex-1 min-h-0 overflow-auto">
        <v-progress-linear v-if="preview === undefined" indeterminate />
        <!-- eslint-disable-next-line vue/no-v-html -- sanitized on the server (server/utils/markdown.ts) -->
        <article v-else v-highlight class="markdown-body px-6 py-4 max-w-[60rem]" v-html="preview" />
      </div>
      <commit-dialog v-model="dialog" :repo="repo" :branch="branch" :parent="view!.commit" :default-message="defaultMessage" :changes="changes" @done="done" />
    </template>
  </div>
</template>
