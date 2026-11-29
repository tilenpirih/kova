<script setup lang="ts">
import type { Repo } from '#shared/types/git'
import type { Release } from '#shared/types/issues'
import { mdiDeleteOutline, mdiDownload, mdiFileOutline, mdiPackageVariantClosed, mdiPencilOutline, mdiPlus, mdiTagOutline, mdiUpload } from '@mdi/js'

const props = defineProps<{ repo: Repo }>()
// /owner/repo/releases: tags with notes and files to download, newest first.
const { owner, name } = props.repo
const api = `/api/repos/${owner}/${name}`
useHead({ title: () => `Releases · ${owner}/${name}` })

const { data: releases, refresh } = await useFetch<Release[]>(`${api}/releases`)
const canWrite = props.repo.access !== 'read'
// The newest one that's neither a draft nor a pre-release.
const latest = computed(() => releases.value?.find(r => !r.draft && !r.prerelease)?.id)
const size = (bytes: number) => bytes < 1024 ? `${bytes} B` : bytes < 1024 ** 2 ? `${(bytes / 1024).toFixed(1)} KB` : bytes < 1024 ** 3 ? `${(bytes / 1024 ** 2).toFixed(1)} MB` : `${(bytes / 1024 ** 3).toFixed(2)} GB`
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
    toast.success(files?.length === 1 ? 'File added' : 'Files added')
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
    <div class="page-container py-4 flex flex-col gap-4 max-w-[64rem]">
      <div class="flex flex-wrap items-center gap-2">
        <h2 class="text-title-large">
          Releases
        </h2>
        <v-spacer />
        <v-btn :to="repoPath(owner, name, 'tags')" :prepend-icon="mdiTagOutline" variant="outlined" text="Tags" />
        <v-btn v-if="canWrite && repo.defaultBranch" :prepend-icon="mdiPlus" color="primary" text="New release" @click="edit()" />
      </div>

      <v-card v-for="r in releases" :key="r.id" variant="outlined" class="border-outline-variant">
        <div class="p-4 flex flex-col gap-3">
          <div class="flex flex-wrap items-center gap-2">
            <span class="text-headline-small">{{ r.title }}</span>
            <v-chip v-if="r.id === latest" size="small" color="success" variant="tonal" text="Latest" />
            <v-chip v-if="r.prerelease" size="small" color="warning" variant="tonal" text="Pre-release" />
            <v-chip v-if="r.draft" size="small" variant="outlined" text="Draft" />
            <v-spacer />
            <template v-if="canWrite">
              <v-btn :icon="mdiPencilOutline" variant="text" size="small" :aria-label="`Edit ${r.title}`" @click="edit(r)" />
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
            <span class="text-label-large text-medium-emphasis mb-1">Files</span>
            <div v-for="a in r.assets" :key="a.id" class="flex items-center gap-2 py-1 hairline-b">
              <v-icon :icon="mdiPackageVariantClosed" size="18" class="text-medium-emphasis" />
              <a :href="download(r, a.name)" class="text-body-medium text-primary no-underline hover:underline break-all">{{ a.name }}</a>
              <v-spacer />
              <span class="text-body-small text-medium-emphasis whitespace-nowrap">{{ size(a.size) }} · {{ a.downloads }} {{ a.downloads === 1 ? 'download' : 'downloads' }}</span>
              <v-btn v-if="canWrite" :icon="mdiDeleteOutline" variant="text" size="x-small" :aria-label="`Delete ${a.name}`" @click="removeAsset(r, a.id)" />
            </div>
            <div v-for="format in ['zip', 'tar.gz']" :key="format" class="flex items-center gap-2 py-1 hairline-b">
              <v-icon :icon="mdiFileOutline" size="18" class="text-medium-emphasis" />
              <a :href="archive(r.tag, format)" class="text-body-medium text-primary no-underline hover:underline">Source code ({{ format }})</a>
            </div>
            <label v-if="canWrite" class="mt-2 self-start">
              <v-btn :prepend-icon="mdiUpload" variant="tonal" size="small" :loading="uploading === r.id" text="Add files" tag="span" />
              <input type="file" multiple class="sr-only" @change="upload(r, ($event.target as HTMLInputElement).files)">
            </label>
          </div>
        </div>
      </v-card>
      <v-empty-state
        v-if="!releases?.length" :icon="mdiDownload" headline="No releases yet"
        :text="canWrite ? 'A release is a tag with notes and files to download, such as builds.' : undefined"
      />
    </div>

    <v-dialog v-model="dialog" max-width="720">
      <v-card :title="form.id ? 'Edit release' : 'New release'">
        <v-form class="flex flex-col gap-3 px-4 pb-4" @submit.prevent="save">
          <div class="flex flex-wrap gap-3">
            <v-combobox
              v-model="form.tag" :items="repo.tags" label="Tag" :hint="newTag ? 'A new tag, made when you save' : undefined" persistent-hint
              class="min-w-48 flex-1"
            />
            <v-select v-if="newTag" v-model="form.target" :items="repo.branches" label="From branch" class="min-w-48 flex-1" />
          </div>
          <v-text-field v-model="form.title" label="Title" :placeholder="form.tag || 'The tag, if left empty'" persistent-placeholder />
          <markdown-editor v-model="form.body" :owner="owner" :repo="name" placeholder="What's new" :rows="8" />
          <div class="flex flex-wrap gap-x-6">
            <v-switch v-model="form.prerelease" label="Pre-release" hide-details density="compact" />
            <v-switch v-model="form.draft" label="Draft: only people who can write see it" hide-details density="compact" />
          </div>
          <div class="flex gap-2">
            <v-btn v-if="form.id" :prepend-icon="mdiDeleteOutline" color="error" variant="text" text="Delete" @click="remove(releases!.find(r => r.id === form.id)!)" />
            <v-spacer />
            <v-btn variant="text" text="Cancel" @click="dialog = false" />
            <v-btn type="submit" color="primary" :disabled="!form.tag" text="Save" />
          </div>
        </v-form>
      </v-card>
    </v-dialog>
  </div>
</template>
