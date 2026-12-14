<script setup lang="ts">
import type { Repo, RepoView } from '#shared/types/git'
import { mdiSourceBranch, mdiSourceCommit } from '@mdi/js'

const props = defineProps<{ repo: Repo }>()
const { t } = useI18n({ useScope: 'local' })
const { t: tg } = useI18n({ useScope: 'global' })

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
const editable = computed(() => creating ? view.value?.type === 'tree' : view.value?.blob?.content != null)

const dialog = ref(false)
const defaultMessage = computed(() => creating ? t('Create {name}', { name: fileName.value }) : path.value !== original ? t('Rename {from} to {to}', { from: original, to: path.value }) : t('Update {name}', { name: fileName.value }))
function changes() {
  return creating || path.value === original
    ? [{ path: path.value, content: text.value }]
    : [{ path: path.value, content: text.value }, { path: original, content: null }]
}
const done = (to: string, isNew: boolean) => navigateTo(isNew ? `${repoPath(owner, name, 'compare')}/${branch.value}...${to}` : repoPath(owner, name, 'blob', to, path.value))
const back = () => navigateTo(repoPath(owner, name, creating ? 'tree' : 'blob', view.value?.ref, original))
</script>

<template>
  <div class="flex flex-col">
    <v-alert v-if="error" type="warning" variant="tonal" class="m-4 flex-none" :text="errorMessage(error)" />
    <v-alert v-else-if="!branch" type="info" variant="tonal" class="m-4 flex-none" :text="t('Only a branch can be edited: switch to one first.')" />
    <v-alert v-else-if="!editable" type="info" variant="tonal" class="m-4 flex-none" :text="t('This file is binary or too big to edit here.')" />
    <template v-else>
      <div class="flex flex-wrap items-center gap-2 px-4 py-2 hairline-b">
        <v-chip :prepend-icon="mdiSourceBranch" variant="outlined" size="small" :text="branch" />
        <v-text-field
          v-model="path" density="compact" hide-details class="font-code min-w-60 flex-1 max-w-[40rem]" :aria-label="t('File path')"
          :placeholder="creating ? t('Name the file; a / makes folders') : undefined" :autofocus="creating"
        />
        <v-spacer />
        <v-btn variant="text" :text="tg('Cancel')" @click="back" />
        <v-btn color="primary" :prepend-icon="mdiSourceCommit" :disabled="!fileName" :text="t('Commit changes…')" @click="dialog = true" />
      </div>
      <code-editor :key="fileName.split('.').at(-1)" v-model="text" :name="fileName" class="flex-1 min-h-0" />
      <commit-dialog v-model="dialog" :repo="repo" :branch="branch" :parent="view!.commit" :default-message="defaultMessage" :changes="changes" @done="done" />
    </template>
  </div>
</template>

<i18n lang="json">
{
  "en": {
    "Commit changes…": "Commit changes…",
    "Create {name}": "Create {name}",
    "Editing {path}": "Editing {path}",
    "File path": "File path",
    "Name the file; a / makes folders": "Name the file; a / makes folders",
    "New file": "New file",
    "Not found": "Not found",
    "Only a branch can be edited: switch to one first.": "Only a branch can be edited: switch to one first.",
    "Rename {from} to {to}": "Rename {from} to {to}",
    "This file is binary or too big to edit here.": "This file is binary or too big to edit here.",
    "Update {name}": "Update {name}"
  },
  "sl": {
    "Commit changes…": "Shrani spremembe …",
    "Create {name}": "Ustvari {name}",
    "Editing {path}": "Urejanje {path}",
    "File path": "Pot datoteke",
    "Name the file; a / makes folders": "Poimenujte datoteko; znak / ustvari mape",
    "New file": "Nova datoteka",
    "Not found": "Ni najdeno",
    "Only a branch can be edited: switch to one first.": "Urejati je mogoče le vejo: najprej preklopite nanjo.",
    "Rename {from} to {to}": "Preimenuj {from} v {to}",
    "This file is binary or too big to edit here.": "Ta datoteka je binarna ali prevelika za urejanje tukaj.",
    "Update {name}": "Posodobi {name}"
  }
}
</i18n>
