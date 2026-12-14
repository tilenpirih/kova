<script setup lang="ts">
import type { Repo } from '#shared/types/git'
import type { Release } from '#shared/types/issues'
import { mdiDeleteOutline, mdiDownload, mdiFileOutline, mdiPackageVariantClosed, mdiPencilOutline, mdiPlus, mdiTagOutline, mdiUpload } from '@mdi/js'

const props = defineProps<{ repo: Repo }>()
const { t } = useI18n({ useScope: 'local' })
const { t: tg } = useI18n({ useScope: 'global' })

// /owner/repo/releases: tags with notes and files to download, newest first.
const { owner, name } = props.repo
const api = `/api/repos/${owner}/${name}`
useHead({ title: () => `Releases · ${owner}/${name}` })

const { data: releases, refresh } = await useFetch<Release[]>(`${api}/releases`)
const canWrite = props.repo.access !== 'read'
// The newest one that's neither a draft nor a pre-release.
const latest = computed(() => releases.value?.find(r => !r.draft && !r.prerelease)?.id)
const download = (r: Release, file: string) => `${repoPath(owner, name, 'releases', 'download', r.tag)}/${encodeURIComponent(file)}`
const archive = (tag: string, format: string) => `${repoPath(owner, name, 'archive', tag)}.${format}`

const dialog = ref(false)
const empty = () => ({ id: undefined as number | undefined, tag: '', target: props.repo.defaultBranch ?? '', title: '', body: '', draft: false, prerelease: false })
const form = reactive(empty())
const newTag = computed(() => !!form.tag && !props.repo.tags.includes(form.tag))
function edit(r?: Release) {
  Object.assign(form, r ? { id: r.id, tag: r.tag, target: '', title: r.title, body: r.body, draft: r.draft, prerelease: r.prerelease } : empty())
  dialog.value = true
}
async function save() {
  try {
    await $fetch(`${api}/releases`, { method: 'POST', body: form })
    dialog.value = false
    // A new tag shows in the repo's header and the tags page too.
    await refreshNuxtData()
  }
  catch (e) {
    toast.error(e)
  }
}
async function remove(r: Release) {
  await $fetch(`${api}/releases/${r.id}`, { method: 'DELETE' }).catch(toast.error)
  dialog.value = false
  await refresh()
}

// Files go up one by one as the request's body, so the server streams them to disk.
const uploading = ref<number>()
async function upload(r: Release, files: FileList | null) {
  uploading.value = r.id
  try {
    for (const file of files ?? [])
      await $fetch(`${api}/releases/${r.id}/assets`, { method: 'PUT', query: { name: file.name }, body: file })
    toast.success(t('File added | Files added', files?.length ?? 0))
  }
  catch (e) {
    toast.error(e)
  }
  uploading.value = undefined
  await refresh()
}
async function removeAsset(r: Release, id: number) {
  await $fetch(`${api}/releases/${r.id}/assets/${id}`, { method: 'DELETE' }).catch(toast.error)
  await refresh()
}
</script>

<template>
  <div class="overflow-auto">
    <div class="page-container py-6 flex flex-col gap-4">
      <div class="flex flex-wrap items-center gap-2">
        <h2 class="text-title-large">
          {{ tg('Releases') }}
        </h2>
        <v-spacer />
        <v-btn :to="repoPath(owner, name, 'tags')" :prepend-icon="mdiTagOutline" variant="outlined" :text="t('Tags')" />
        <v-btn v-if="canWrite && repo.defaultBranch" :prepend-icon="mdiPlus" color="primary" :text="t('New release')" @click="edit()" />
      </div>

      <v-card v-for="r in releases" :key="r.id" variant="outlined" class="border-outline-variant">
        <div class="p-4 flex flex-col gap-3">
          <div class="flex flex-wrap items-center gap-2">
            <span class="text-headline-small">{{ r.title }}</span>
            <v-chip v-if="r.id === latest" size="small" color="success" variant="tonal" :text="t('Latest')" />
            <v-chip v-if="r.prerelease" size="small" color="warning" variant="tonal" :text="t('Pre-release')" />
            <v-chip v-if="r.draft" size="small" variant="outlined" :text="tg('Draft')" />
            <v-spacer />
            <template v-if="canWrite">
              <v-btn :icon="mdiPencilOutline" variant="text" size="small" :aria-label="t('Edit {title}', { title: r.title })" @click="edit(r)" />
            </template>
          </div>
          <div class="flex flex-wrap items-center gap-x-3 gap-y-1 text-body-small text-medium-emphasis">
            <nuxt-link :to="repoPath(owner, name, 'tree', r.tag)" class="flex items-center gap-1 font-code text-primary no-underline hover:underline">
              <v-icon :icon="mdiTagOutline" size="16" />{{ r.tag }}
            </nuxt-link>
            <span v-if="r.author" class="flex items-center gap-1"><user-avatar :name="r.author" :size="18" />{{ r.author }}</span>
            <span :title="fullDate(r.createdAt)">{{ timeAgo(r.createdAt) }}</span>
          </div>
          <!-- eslint-disable-next-line vue/no-v-html -- sanitized on the server (server/utils/markdown.ts) -->
          <article v-if="r.body" v-highlight class="markdown-body" v-html="r.html" />

          <div class="flex flex-col">
            <span class="text-label-large text-medium-emphasis mb-1">{{ tg('Files') }}</span>
            <div v-for="a in r.assets" :key="a.id" class="flex items-center gap-2 py-1 hairline-b">
              <v-icon :icon="mdiPackageVariantClosed" size="18" class="text-medium-emphasis" />
              <a :href="download(r, a.name)" class="text-body-medium text-primary no-underline hover:underline break-all">{{ a.name }}</a>
              <v-spacer />
              <span class="text-body-small text-medium-emphasis whitespace-nowrap">{{ formatBytes(a.size) }} · {{ t('{count} download | {count} downloads', a.downloads) }}</span>
              <v-btn v-if="canWrite" :icon="mdiDeleteOutline" variant="text" size="x-small" :aria-label="tg('Delete {name}', { name: a.name })" @click="removeAsset(r, a.id)" />
            </div>
            <div v-for="format in ['zip', 'tar.gz']" :key="format" class="flex items-center gap-2 py-1 hairline-b">
              <v-icon :icon="mdiFileOutline" size="18" class="text-medium-emphasis" />
              <a :href="archive(r.tag, format)" class="text-body-medium text-primary no-underline hover:underline">{{ t('Source code ({format})', { format }) }}</a>
            </div>
            <label v-if="canWrite" class="mt-2 self-start">
              <v-btn :prepend-icon="mdiUpload" variant="tonal" size="small" :loading="uploading === r.id" :text="t('Add files')" tag="span" />
              <input type="file" multiple class="sr-only" @change="upload(r, ($event.target as HTMLInputElement).files)">
            </label>
          </div>
        </div>
      </v-card>
      <v-empty-state
        v-if="!releases?.length" :icon="mdiDownload" :headline="t('No releases yet')"
        :text="canWrite ? t('A release is a tag with notes and files to download, such as builds.') : undefined"
      />
    </div>

    <v-dialog v-model="dialog" max-width="720">
      <v-card :title="form.id ? t('Edit release') : t('New release')">
        <v-form class="flex flex-col gap-3 px-4 pb-4" @submit.prevent="save">
          <div class="flex flex-wrap gap-3">
            <v-combobox
              v-model="form.tag" :items="repo.tags" :label="t('Tag')" :hint="newTag ? t('A new tag, made when you save') : undefined" persistent-hint
              class="min-w-48 flex-1"
            />
            <v-select v-if="newTag" v-model="form.target" :items="repo.branches" :label="t('From branch')" class="min-w-48 flex-1" />
          </div>
          <v-text-field v-model="form.title" :label="tg('Title')" :placeholder="form.tag || t('The tag, if left empty')" persistent-placeholder />
          <markdown-editor v-model="form.body" :owner="owner" :repo="name" :placeholder="t('What\'s new')" :rows="8" />
          <div class="flex flex-wrap gap-x-6">
            <v-switch v-model="form.prerelease" :label="t('Pre-release')" hide-details density="compact" />
            <v-switch v-model="form.draft" :label="t('Draft: only people who can write see it')" hide-details density="compact" />
          </div>
          <div class="flex gap-2">
            <v-btn v-if="form.id" :prepend-icon="mdiDeleteOutline" color="error" variant="text" :text="tg('Delete')" @click="remove(releases!.find(r => r.id === form.id)!)" />
            <v-spacer />
            <v-btn variant="text" :text="tg('Cancel')" @click="dialog = false" />
            <v-btn type="submit" color="primary" :disabled="!form.tag" :text="tg('Save')" />
          </div>
        </v-form>
      </v-card>
    </v-dialog>
  </div>
</template>

<i18n lang="json">
{
  "en": {
    "A new tag, made when you save": "A new tag, made when you save",
    "A release is a tag with notes and files to download, such as builds.": "A release is a tag with notes and files to download, such as builds.",
    "Add files": "Add files",
    "Draft: only people who can write see it": "Draft: only people who can write see it",
    "Edit release": "Edit release",
    "Edit {title}": "Edit {title}",
    "File added | Files added": "File added | Files added",
    "From branch": "From branch",
    "Latest": "Latest",
    "New release": "New release",
    "No releases yet": "No releases yet",
    "Pre-release": "Pre-release",
    "Source code ({format})": "Source code ({format})",
    "Tag": "Tag",
    "Tags": "Tags",
    "The tag, if left empty": "The tag, if left empty",
    "What's new": "What's new",
    "{count} download | {count} downloads": "{count} download | {count} downloads"
  },
  "sl": {
    "A new tag, made when you save": "Nova značka, ustvarjena ob shranjevanju",
    "A release is a tag with notes and files to download, such as builds.": "Izdaja je značka z opombami in datotekami za prenos, na primer z gradnjami.",
    "Add files": "Dodaj datoteke",
    "Draft: only people who can write see it": "Osnutek: vidijo ga le tisti, ki lahko pišejo",
    "Edit release": "Uredi izdajo",
    "Edit {title}": "Uredi {title}",
    "File added | Files added": "Dodana datoteka | Dodani datoteki | Dodane datoteke | Dodane datoteke",
    "From branch": "Iz veje",
    "Latest": "Najnovejša",
    "New release": "Nova izdaja",
    "No releases yet": "Še ni izdaj",
    "Pre-release": "Predizdaja",
    "Source code ({format})": "Izvorna koda ({format})",
    "Tag": "Značka",
    "Tags": "Značke",
    "The tag, if left empty": "Značka, če ostane prazno",
    "What's new": "Novosti",
    "{count} download | {count} downloads": "{count} prenos | {count} prenosa | {count} prenosi | {count} prenosov"
  }
}
</i18n>
