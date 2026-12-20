<script setup lang="ts">
import type { Repo } from '#shared/types/git'
import type { Release } from '#shared/types/issues'
import { mdiDeleteOutline, mdiDownload, mdiFileOutline, mdiPackageVariantClosed, mdiPencilOutline, mdiPlus, mdiTagOutline, mdiUpload } from '@mdi/js'

const props = defineProps<{ repo: Repo }>()

// /owner/repo/releases: tags with notes and files to download, newest first.
const { owner, name } = props.repo
const api = `/api/repos/${owner}/${name}`
useHead({ title: () => `${t('Releases')} · ${owner}/${name}` })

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
          {{ t('Releases') }}
        </h2>
        <div class="flex-grow-1" />
        <app-btn :to="repoPath(owner, name, 'tags')" :prepend-icon="mdiTagOutline" variant="outlined" :text="t('Tags')" />
        <app-btn v-if="canWrite && repo.defaultBranch" :prepend-icon="mdiPlus" color="primary" :text="t('New release')" @click="edit()" />
      </div>

      <app-card v-for="r in releases" :key="r.id" variant="outlined" class="border-outline-variant">
        <div class="p-4 flex flex-col gap-3">
          <div class="flex flex-wrap items-center gap-2">
            <span class="text-headline-small">{{ r.title }}</span>
            <app-chip v-if="r.id === latest" size="small" color="success" variant="tonal" :text="t('Latest')" />
            <app-chip v-if="r.prerelease" size="small" color="warning" variant="tonal" :text="t('Pre-release')" />
            <app-chip v-if="r.draft" size="small" variant="outlined" :text="t('Draft')" />
            <div class="flex-grow-1" />
            <template v-if="canWrite">
              <app-btn :icon="mdiPencilOutline" variant="text" size="small" :aria-label="t('Edit {title}', { title: r.title })" @click="edit(r)" />
            </template>
          </div>
          <div class="flex flex-wrap items-center gap-x-3 gap-y-1 text-body-small text-medium-emphasis">
            <nuxt-link :to="repoPath(owner, name, 'tree', r.tag)" class="flex items-center gap-1 font-code text-primary no-underline hover:underline">
              <app-icon :icon="mdiTagOutline" size="16" />{{ r.tag }}
            </nuxt-link>
            <span v-if="r.author" class="flex items-center gap-1"><user-avatar :name="r.author" :size="18" />{{ r.author }}</span>
            <span :title="fullDate(r.createdAt)">{{ timeAgo(r.createdAt) }}</span>
          </div>
          <!-- Sanitized on the server (server/utils/markdown.ts). <raw-html>, not v-html: RawHtml.ts. -->
          <raw-html v-if="r.body" v-highlight class="markdown-body" tag="article" :html="r.html" />

          <div class="flex flex-col">
            <span class="text-label-large text-medium-emphasis mb-1">{{ t('Files') }}</span>
            <div v-for="a in r.assets" :key="a.id" class="flex items-center gap-2 py-1 hairline-b">
              <app-icon :icon="mdiPackageVariantClosed" size="18" class="text-medium-emphasis" />
              <a :href="download(r, a.name)" class="text-body-medium text-primary no-underline hover:underline break-all">{{ a.name }}</a>
              <div class="flex-grow-1" />
              <span class="text-body-small text-medium-emphasis whitespace-nowrap">{{ formatBytes(a.size) }} · {{ t('{count} download | {count} downloads', a.downloads) }}</span>
              <app-btn v-if="canWrite" :icon="mdiDeleteOutline" variant="text" size="x-small" :aria-label="t('Delete {name}', { name: a.name })" @click="removeAsset(r, a.id)" />
            </div>
            <div v-for="format in ['zip', 'tar.gz']" :key="format" class="flex items-center gap-2 py-1 hairline-b">
              <app-icon :icon="mdiFileOutline" size="18" class="text-medium-emphasis" />
              <a :href="archive(r.tag, format)" class="text-body-medium text-primary no-underline hover:underline">{{ t('Source code ({format})', { format }) }}</a>
            </div>
            <label v-if="canWrite" class="mt-2 self-start">
              <app-btn :prepend-icon="mdiUpload" variant="tonal" size="small" :loading="uploading === r.id" :text="t('Add files')" tag="span" />
              <input type="file" multiple class="sr-only" @change="upload(r, ($event.target as HTMLInputElement).files)">
            </label>
          </div>
        </div>
      </app-card>
      <app-empty-state
        v-if="!releases?.length" :icon="mdiDownload" :headline="t('No releases yet')"
        :text="canWrite ? t('A release is a tag with notes and files to download, such as builds.') : undefined"
      />
    </div>

    <app-dialog v-model="dialog" max-width="720">
      <app-card :title="form.id ? t('Edit release') : t('New release')">
        <form novalidate class="flex flex-col gap-3 px-4 pb-4" @submit.prevent="save">
          <div class="flex flex-wrap gap-3">
            <app-select
              v-model="form.tag"
              combobox :items="repo.tags" :label="t('Tag')" :hint="newTag ? t('A new tag, made when you save') : undefined" persistent-hint
              class="min-w-48 flex-1"
            />
            <app-select v-if="newTag" v-model="form.target" :items="repo.branches" :label="t('From branch')" class="min-w-48 flex-1" />
          </div>
          <app-text-field v-model="form.title" :label="t('Title')" :placeholder="form.tag || t('The tag, if left empty')" persistent-placeholder />
          <markdown-editor v-model="form.body" :owner="owner" :repo="name" :placeholder="t('What\'s new')" :rows="8" />
          <div class="flex flex-wrap gap-x-6">
            <app-switch v-model="form.prerelease" :label="t('Pre-release')" hide-details density="compact" />
            <app-switch v-model="form.draft" :label="t('Draft: only people who can write see it')" hide-details density="compact" />
          </div>
          <div class="flex gap-2">
            <app-btn v-if="form.id" :prepend-icon="mdiDeleteOutline" color="error" variant="text" :text="t('Delete')" @click="remove(releases!.find(r => r.id === form.id)!)" />
            <div class="flex-grow-1" />
            <app-btn variant="text" :text="t('Cancel')" @click="dialog = false" />
            <app-btn type="submit" color="primary" :disabled="!form.tag" :text="t('Save')" />
          </div>
        </form>
      </app-card>
    </app-dialog>
  </div>
</template>
