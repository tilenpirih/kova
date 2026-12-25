<script setup lang="ts">
import type { Repo } from '#shared/types/git'
import type { Release } from '#shared/types/issues'
import { mdiAutoFix, mdiCompare, mdiDeleteOutline, mdiDownload, mdiFileOutline, mdiPackageVariantClosed, mdiPencilOutline, mdiPlus, mdiTagOutline, mdiUpload } from '@mdi/js'

const props = defineProps<{ repo: Repo }>()

// /owner/repo/releases: tags with notes and files to download, newest first.
const { owner, name } = props.repo
const api = `/api/repos/${owner}/${name}`
useHead({
  title: () => `${t('Releases')} · ${owner}/${name}`,
  link: [{ rel: 'alternate', type: 'application/atom+xml', title: t('Releases'), href: `/${owner}/${name}/releases.atom` }],
})

// So many at a time, and one more: the last one shown is compared with it. A link to one (#v1.2.0) shows it too.
const limit = ref(31)
const tag = ref<string>()
const { data: releases, refresh, status } = await useLiveFetch<Release[]>(`${api}/releases`, { query: { limit, tag } })
const shown = computed(() => {
  const list = releases.value ?? []
  return list.length >= limit.value && list.at(-1)!.tag !== tag.value ? list.slice(0, -1) : list
})
const route = useRoute()
onMounted(async () => {
  const id = decodeURIComponent(route.hash.slice(1))
  if (!id || shown.value.length < limit.value - 1 || shown.value.some(r => r.tag === id))
    return
  tag.value = id
  await until(() => shown.value.some(r => r.tag === id)).toBe(true, { timeout: 10_000 })
  await nextTick()
  document.getElementById(id)?.scrollIntoView()
})
const canWrite = props.repo.access !== 'read'
// The release before each (drafts and tags not pushed yet apart), to compare it with.
const before = computed(() => {
  const there = (releases.value ?? []).filter(r => !r.draft && props.repo.tags.includes(r.tag))
  return Object.fromEntries(there.map((r, i) => [r.id, there[i + 1]?.tag]))
})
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
const saving = ref(false)
async function save() {
  if (saving.value)
    return
  saving.value = true
  try {
    await $fetch(`${api}/releases`, { method: 'POST', body: form })
    dialog.value = false
    // A new tag shows in the repo's header and the tags page too.
    await refreshNuxtData()
  }
  catch (e) {
    toast.error(e)
  }
  finally {
    saving.value = false
  }
}
// The pull requests merged since the last release, as a start.
const writing = ref(false)
async function writeNotes() {
  writing.value = true
  try {
    const notes = await $fetch<{ since: string | null, body: string }>(`${api}/releases/notes`, { query: { tag: form.tag, target: form.target || undefined } })
    if (notes.body)
      form.body = [form.body.trim(), notes.body].filter(Boolean).join('\n\n')
    else
      toast.info(notes.since ? t('Nothing new since {tag}', { tag: notes.since }) : t('Nothing to write about yet'))
  }
  catch (e) {
    toast.error(e)
  }
  writing.value = false
}
async function remove(r: Release) {
  if (!await confirmed({ title: t('Delete the release {name}?', { name: r.title }), text: r.assets.length ? t('Its notes and files go with it. The tag stays.') : t('Its notes go with it. The tag stays.'), action: t('Delete') }))
    return
  await $fetch(`${api}/releases/${r.id}`, { method: 'DELETE' }).catch(toast.error)
  dialog.value = false
  await refresh()
}

// Files go up one by one as the request's body, so the server streams them to disk.
const uploading = ref<number>()
async function upload(r: Release, input: HTMLInputElement) {
  const files = [...input.files ?? []]
  // So the same file can be picked again.
  input.value = ''
  if (!files.length || uploading.value)
    return
  uploading.value = r.id
  try {
    for (const file of files)
      await $fetch(`${api}/releases/${r.id}/assets`, { method: 'PUT', query: { name: file.name }, body: file })
    toast.success(t('File added | Files added', files.length))
  }
  catch (e) {
    toast.error(e)
  }
  uploading.value = undefined
  await refresh()
}
async function removeAsset(r: Release, asset: Release['assets'][number]) {
  if (!await confirmed({ title: t('Delete {name}?', { name: asset.name }), text: t('Links to it stop working.'), action: t('Delete') }))
    return
  await $fetch(`${api}/releases/${r.id}/assets/${asset.id}`, { method: 'DELETE' }).catch(toast.error)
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
        <v-spacer />
        <v-btn :to="repoPath(owner, name, 'tags')" :prepend-icon="mdiTagOutline" variant="outlined" :text="t('Tags')" />
        <v-btn v-if="canWrite && repo.defaultBranch" :prepend-icon="mdiPlus" color="primary" :text="t('New release')" @click="edit()" />
      </div>

      <v-card v-for="r in shown" :id="r.tag" :key="r.id" variant="outlined" class="border-outline-variant">
        <div class="p-4 flex flex-col gap-3">
          <div class="flex flex-wrap items-center gap-2">
            <span class="text-headline-small">{{ r.title }}</span>
            <v-chip v-if="r.id === latest" size="small" color="success" variant="tonal" :text="t('Latest')" />
            <v-chip v-if="r.prerelease" size="small" color="warning" variant="tonal" :text="t('Pre-release')" />
            <v-chip v-if="r.draft" size="small" variant="outlined" :text="t('Draft')" />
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
            <nuxt-link v-if="before[r.id]" :to="comparePath(owner, name, before[r.id]!, r.tag)" class="flex items-center gap-1 text-primary no-underline hover:underline">
              <v-icon :icon="mdiCompare" size="16" />{{ t('Changes since {tag}', { tag: before[r.id]! }) }}
            </nuxt-link>
          </div>
          <!-- eslint-disable-next-line vue/no-v-html -- sanitized on the server (server/utils/markdown.ts) -->
          <article v-if="r.body" v-highlight class="markdown-body" v-html="r.html" />

          <div class="flex flex-col">
            <span class="text-label-large text-medium-emphasis mb-1">{{ t('Files') }}</span>
            <div v-for="a in r.assets" :key="a.id" class="flex items-center gap-2 py-1 hairline-b">
              <v-icon :icon="mdiPackageVariantClosed" size="18" class="text-medium-emphasis" />
              <a :href="download(r, a.name)" class="text-body-medium text-primary no-underline hover:underline break-all">{{ a.name }}</a>
              <v-spacer />
              <span class="text-body-small text-medium-emphasis whitespace-nowrap">{{ formatBytes(a.size) }} · {{ t('{count} download | {count} downloads', a.downloads) }}</span>
              <v-btn v-if="canWrite" :icon="mdiDeleteOutline" variant="text" size="x-small" :aria-label="t('Delete {name}', { name: a.name })" @click="removeAsset(r, a)" />
            </div>
            <div v-for="format in ['zip', 'tar.gz']" :key="format" class="flex items-center gap-2 py-1 hairline-b">
              <v-icon :icon="mdiFileOutline" size="18" class="text-medium-emphasis" />
              <a :href="archive(r.tag, format)" class="text-body-medium text-primary no-underline hover:underline">{{ t('Source code ({format})', { format }) }}</a>
            </div>
            <label v-if="canWrite" class="mt-2 self-start">
              <v-btn :prepend-icon="mdiUpload" variant="tonal" size="small" :loading="uploading === r.id" :text="t('Add files')" tag="span" />
              <input type="file" multiple class="sr-only" @change="upload(r, $event.target as HTMLInputElement)">
            </label>
          </div>
        </div>
      </v-card>
      <v-btn v-if="releases && releases.length > shown.length" variant="text" class="self-center" :loading="status === 'pending'" :text="t('Show older')" @click="limit = releases.length + 30" />
      <v-empty-state
        v-if="!releases?.length" :icon="mdiDownload" :headline="t('No releases yet')"
        :text="canWrite ? t('A release is a tag with notes and files to download, such as builds.') : undefined"
      />
    </div>

    <v-dialog v-model="dialog" max-width="720" :persistent="!!form.body">
      <v-card :title="form.id ? t('Edit release') : t('New release')">
        <v-form class="flex flex-col gap-3 px-4 pb-4" @submit.prevent="save">
          <div class="flex flex-wrap gap-3">
            <v-combobox
              v-model="form.tag" :items="repo.tags" :label="t('Tag')" :hint="newTag ? t('A new tag, made when you save') : undefined" persistent-hint
              class="min-w-48 flex-1"
            />
            <pick-list v-if="newTag" v-model="form.target" :items="repo.branches" :label="t('From branch')" class="min-w-48 flex-1" />
          </div>
          <v-text-field v-model="form.title" :label="t('Title')" :placeholder="form.tag || t('The tag, if left empty')" persistent-placeholder />
          <markdown-editor v-model="form.body" :owner="owner" :repo="name" :placeholder="t('What\'s new')" :rows="8" />
          <v-btn :prepend-icon="mdiAutoFix" variant="text" size="small" class="self-start -my-1" :loading="writing" :disabled="!form.tag" :text="t('Write them from what was merged')" @click="writeNotes" />
          <div class="flex flex-wrap gap-x-6">
            <v-switch v-model="form.prerelease" :label="t('Pre-release')" hide-details density="compact" />
            <v-switch v-model="form.draft" :label="t('Draft: only people who can write see it')" hide-details density="compact" />
          </div>
          <div class="flex flex-wrap justify-end gap-2">
            <v-btn v-if="form.id" :prepend-icon="mdiDeleteOutline" color="error" variant="text" :text="t('Delete')" @click="remove(releases!.find(r => r.id === form.id)!)" />
            <v-spacer />
            <v-btn variant="text" :text="t('Cancel')" @click="dialog = false" />
            <v-btn type="submit" color="primary" :loading="saving" :disabled="!form.tag" :text="t('Save')" />
          </div>
        </v-form>
      </v-card>
    </v-dialog>
  </div>
</template>
