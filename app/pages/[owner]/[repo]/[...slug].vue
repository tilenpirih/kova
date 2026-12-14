<script setup lang="ts">
import type { CodeViewItem, CodeViewLineSelection } from '@pierre/diffs'
import type { Commit, Repo, RepoView } from '#shared/types/git'
import { mdiAccountDetailsOutline, mdiCodeTags, mdiContentCopy, mdiDeleteOutline, mdiDotsVertical, mdiDownload, mdiFileOutline, mdiFilePlusOutline, mdiHistory, mdiMagnify, mdiPackageVariantClosed, mdiPencilOutline, mdiRenameOutline, mdiSourceBranch, mdiSourceRepository, mdiTagOutline, mdiUpload } from '@mdi/js'

const props = defineProps<{ repo: Repo }>()
const { t: tg } = useI18n({ useScope: 'global' })
const { t, locale } = useI18n({ useScope: 'local' })

// The code: /owner/repo (the default branch), /owner/repo/tree/<ref>/<path> and /blob/<ref>/<path>. Either prefix
// opens files and directories alike; the path decides. /blame/<ref>/<path> shows a file's lines with their commits.
// One page for the whole repo, so the file tree keeps its state. Its routes (:kind and :spec, and the repo's home)
// are in app/router.options.ts.
definePageMeta({
  key: route => `${route.params.owner}/${route.params.repo}`,
})

const route = useRoute()
const router = useRouter()
const { owner, name } = props.repo
const api = `/api/repos/${owner}/${name}`

const spec = computed(() => [route.params.spec ?? []].flat().join('/') || props.repo.defaultBranch || '')
const blaming = computed(() => route.params.kind === 'blame')
const { data: view, error, status } = await useFetch<RepoView>(`${api}/view`, { query: { spec }, immediate: Boolean(spec.value) })
// The tree's paths load in the browser only (it's client-side), once per commit.
const { data: files } = useFetch<string[]>(`${api}/files`, { query: { commit: computed(() => view.value?.commit) }, server: false, immediate: Boolean(view.value) })
// Beside the top folder, as GitHub's sidebar: languages, the latest release, and the number of commits by the last one.
// In the browser, once per commit, so the page never waits for git to count.
const home = computed(() => view.value?.type === 'tree' && !view.value.path)
const dates = useDates()
// `enabled`, not `immediate: false`: a fetch that wasn't immediate never runs when its query changes, so the sidebar
// stayed empty on coming to the top folder from a subfolder.
const aboutCommit = ref(home.value ? view.value!.commit : '')
watch([home, () => view.value?.commit], ([h, c]) => h && c && (aboutCommit.value = c))
interface About { languages: { name: string, color: string, percent: number }[], commits: number, releases: { count: number, latest: { tag: string, title: string, createdAt: string } } | null }
const { data: about } = useFetch<About>(`${api}/about`, { query: { commit: aboutCommit }, server: false, enabled: () => !!aboutCommit.value })
// Each entry's last commit, beside it as on GitHub: after the page, since a folder's history can take git a moment.
const folderAt = computed(() => view.value?.type === 'tree' ? { commit: view.value.commit, path: view.value.path } : undefined)
const { data: lastLoaded } = useFetch<{ commit: string, path: string, entries: Record<string, Commit> }>(`${api}/last-commits`, {
  query: { commit: computed(() => folderAt.value?.commit), path: computed(() => folderAt.value?.path) },
  server: false,
  enabled: () => !!folderAt.value,
})
const lastOf = computed(() => lastLoaded.value?.commit === folderAt.value?.commit && lastLoaded.value?.path === folderAt.value?.path ? lastLoaded.value!.entries : {})
useHead({ title: () => view.value?.path ? `${view.value.path} · ${owner}/${name}` : `${owner}/${name}` })

const link = (kind: 'tree' | 'blob' | 'blame' | 'raw' | 'commits' | 'edit', path?: string, ref = view.value?.ref) => repoPath(owner, name, kind, ref, path)
const crumbs = computed(() => {
  const parts = view.value?.path.split('/').filter(Boolean) ?? []
  return parts.map((title, i) => ({ title, path: parts.slice(0, i + 1).join('/') }))
})

// The tree's id for the current path: a directory's ends in '/'.
const treeSelected = computed(() => view.value?.type === 'tree' && view.value.path ? `${view.value.path}/` : view.value?.path)
const onTreeSelect = (id: string) => navigateTo(link(id.endsWith('/') ? 'tree' : 'blob', id.replace(/\/$/, '')))
const onRefChange = (ref: string) => navigateTo(link(blaming.value ? 'blame' : view.value?.type ?? 'tree', view.value?.path, ref))
const archive = (format: 'zip' | 'tar.gz') => `${repoPath(owner, name, 'archive', view.value?.ref)}.${format}`

const IMAGE = /\.(?:png|jpe?g|gif|webp|avif|svg|ico|bmp)$/i
const blob = computed(() => view.value?.blob)
const items = computed<CodeViewItem<undefined>[]>(() => blob.value?.content == null
  ? []
  : [{ id: blob.value.sha, type: 'file', file: { name: view.value!.path, contents: blob.value.content, cacheKey: blob.value.sha }, version: 0 }])

// #L12 or #L12-L20 in the URL, as on GitHub; selecting lines writes it.
const lines = computed((): CodeViewLineSelection | null => {
  const match = /^#L(\d+)(?:-L(\d+))?$/.exec(route.hash)
  return match && blob.value ? { id: blob.value.sha, range: { start: Number(match[1]), end: Number(match[2] ?? match[1]) } } : null
})
function onLines(selection: CodeViewLineSelection | null) {
  const range = selection?.range
  const [from, to] = range ? [Math.min(range.start, range.end), Math.max(range.start, range.end)] : []
  router.replace({ hash: from ? (from === to ? `#L${from}` : `#L${from}-L${to}`) : '' })
}

// Editing in the browser: on a branch, for people who can write (protection is checked when committing).
const canEdit = computed(() => props.repo.access !== 'read' && !props.repo.archived && !!view.value && props.repo.branches.includes(view.value.ref))
const deleting = ref(false)
const uploading = ref(false)
const uploads = ref<File[]>([])
function base64(f: File) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result).split(',')[1] ?? '')
    reader.onerror = reject
    reader.readAsDataURL(f)
  })
}
// Files dropped on a folder's listing: the upload dialog, with them in it.
const listing = useTemplateRef<HTMLElement>('listing')
const { isOverDropZone } = useDropZone(listing, {
  onDrop: files => {
    if (!canEdit.value || !files?.length)
      return
    uploads.value = files
    uploading.value = true
  },
})
// Uploads go into the folder shown, or the one the tree's menu was opened on.
const uploadDir = ref<string>()
const uploadInto = computed(() => uploadDir.value ?? (blob.value ? view.value!.path.split('/').slice(0, -1).join('/') : view.value?.path ?? ''))
watch(uploading, open => !open && (uploadDir.value = undefined))
function openUpload(dir: string) {
  uploadDir.value = dir
  uploading.value = true
}
const uploadChanges = () => Promise.all(uploads.value.map(async f => ({ path: uploadInto.value ? `${uploadInto.value}/${f.name}` : f.name, content: await base64(f), base64: true })))
function committed(to: string, isNew: boolean, path?: string, kind: 'tree' | 'blob' = 'tree') {
  uploads.value = []
  return navigateTo(isNew ? `${repoPath(owner, name, 'compare')}/${view.value!.ref}...${to}` : repoPath(owner, name, kind, to, path))
}

// The tree's context menu: copy a path, its history; on a branch you can write to, edit, add, rename and delete,
// a folder with everything in it, in one commit.
const { copy } = useClipboard()
const parentOf = (path: string) => path.split('/').slice(0, -1).join('/')
function treeMenu(item: { kind: 'file' | 'directory', path: string }) {
  const edit = !canEdit.value
    ? []
    : item.kind === 'file'
      ? [{ title: tg('Edit'), icon: mdiPencilOutline, action: 'edit' }]
      : [{ title: t('New file'), icon: mdiFilePlusOutline, action: 'new' }, { title: t('Upload'), icon: mdiUpload, action: 'upload' }]
  const change = canEdit.value ? [{ title: t('Rename…'), icon: mdiRenameOutline, action: 'rename' }, { title: t('Delete…'), icon: mdiDeleteOutline, action: 'delete', danger: true }] : []
  return [...edit, { title: t('Copy path'), icon: mdiContentCopy, action: 'copy' }, { title: tg('History'), icon: mdiHistory, action: 'history' }, ...change]
}
// move: dragged in the tree, `items` into the folder `to`.
const treeChange = ref<{ action: 'rename' | 'delete' | 'move', path: string, dir: boolean, to: string, items?: { path: string, dir: boolean }[] }>()
// Open apart from what it changes: closing must not unmount the dialog before it says where the commit went.
const changing = ref(false)
function onTreeAction(action: string, item: { kind: 'file' | 'directory', path: string }) {
  const path = item.path.replace(/\/$/, '')
  const dir = item.kind === 'directory'
  if (action === 'copy')
    copy(path).then(() => toast.success(t('Path copied')))
  else if (action === 'history')
    navigateTo(link('commits', path))
  else if (action === 'edit')
    navigateTo(link('edit', path))
  else if (action === 'new')
    navigateTo(`${link('edit', path)}?new`)
  else if (action === 'upload')
    openUpload(path)
  else if (action === 'rename' || action === 'delete')
    openChange({ action, path, dir, to: path })
}
// Files and folders dragged onto a folder in the tree: one commit moves them all. Closed without it, the tree goes back.
// (Not a template ref: one on a client-only component loops the server render.)
const treeResets = ref(0)
watch(changing, open => !open && treeChange.value?.action === 'move' && treeResets.value++)
function onTreeMove(dragged: { kind: 'file' | 'directory', path: string }[], into: string) {
  const to = into.replace(/\/$/, '')
  const items = dragged.map(i => ({ path: i.path.replace(/\/$/, ''), dir: i.kind === 'directory' })).filter(i => parentOf(i.path) !== to)
  if (!items.length || !canEdit.value) {
    treeResets.value++
    return
  }
  openChange({ action: 'move', path: items[0]!.path, dir: items[0]!.dir, to, items })
}
function openChange(change: NonNullable<typeof treeChange.value>) {
  treeChange.value = change
  changing.value = true
}
const filesText = (n: number) => t('{count} file | {count} files', n)
/** The files a change touches: the file, or everything under the folder. */
const touched = (c: { path: string, dir: boolean }) => c.dir ? (files.value ?? []).filter(f => f.startsWith(`${c.path}/`)) : [c.path]
function treeChanges() {
  const c = treeChange.value!
  if (c.action === 'move') {
    const into = c.to ? `${c.to}/` : ''
    return c.items!.flatMap(i => touched(i).map(from => ({ path: into + i.path.split('/').pop() + from.slice(i.path.length), from })))
  }
  return c.action === 'delete'
    ? touched(c).map(path => ({ path, content: null }))
    : touched(c).map(from => ({ path: c.to.replace(/\/+$/, '') + from.slice(c.path.length), from }))
}
function treeChanged(to: string, isNew: boolean) {
  const c = treeChange.value!
  if (c.action === 'move')
    return committed(to, isNew, c.to)
  return c.action === 'delete' ? committed(to, isNew, parentOf(c.path)) : committed(to, isNew, c.to, c.dir ? 'tree' : 'blob')
}
/** "a.ts", or "a.ts and 2 more". */
const movedText = (c: NonNullable<typeof treeChange.value>) => c.items!.length > 1 ? t('{name} and {count} more', { name: c.items![0]!.path, count: c.items!.length - 1 }) : c.items![0]!.path
</script>

<template>
  <v-empty-state
    v-if="!repo.defaultBranch" :icon="mdiSourceRepository" :headline="t('This repository is empty')"
    :text="t('Push a branch to it and its files show up here.')"
  />
  <div v-else class="flex">
    <aside class="hidden md:flex w-72 shrink-0 flex-col hairline-r">
      <div class="p-2">
        <ref-select :repo="repo" :current="view?.ref" @change="onRefChange" />
      </div>
      <repo-tree
        v-if="files" class="flex-1 min-h-0" :paths="files" :selected="treeSelected" :menu="treeMenu" :movable="canEdit" :resets="treeResets"
        @select="onTreeSelect" @action="onTreeAction" @move="onTreeMove"
      />
    </aside>

    <section class="flex-1 min-w-0 flex flex-col relative">
      <v-progress-linear v-if="status === 'pending'" indeterminate absolute />
      <div class="flex flex-wrap items-center gap-x-2 gap-y-1 px-4 py-2 hairline-b min-h-14">
        <ref-select class="md:hidden w-full" :repo="repo" :current="view?.ref" @change="onRefChange" />
        <nav class="flex flex-wrap items-center gap-1 text-title-small min-w-0" :aria-label="t('Path')">
          <nuxt-link :to="link('tree')" class="text-primary no-underline">
            {{ name }}
          </nuxt-link>
          <template v-for="(c, i) in crumbs" :key="c.path">
            <span class="text-medium-emphasis">/</span>
            <span v-if="i === crumbs.length - 1" class="break-all">{{ c.title }}</span>
            <nuxt-link v-else :to="link('tree', c.path)" class="text-primary no-underline break-all">
              {{ c.title }}
            </nuxt-link>
          </template>
        </nav>
        <!-- One group, right of the path or under it as a whole; on phones a file's rarer actions are in its menu. -->
        <div v-if="blob" class="flex items-center gap-1 ml-auto">
          <span class="text-body-small text-medium-emphasis">{{ formatBytes(blob.size) }}</span>
          <v-btn v-if="blaming" :to="link('blob', view?.path)" :prepend-icon="mdiCodeTags" size="small" variant="text" :text="tg('Code')" />
          <v-btn v-else-if="blob.content != null" :to="link('blame', view?.path)" :prepend-icon="mdiAccountDetailsOutline" size="small" variant="text" :text="t('Blame')" />
          <v-btn v-if="canEdit && !blaming && blob.content != null" :to="link('edit', view?.path)" :icon="mdiPencilOutline" size="small" variant="text" :aria-label="t('Edit this file')" :title="t('Edit this file')" />
          <v-btn v-if="canEdit && !blaming" :icon="mdiDeleteOutline" size="small" variant="text" class="hidden sm:flex" :aria-label="t('Delete this file')" :title="t('Delete this file')" @click="deleting = true" />
          <v-btn :to="link('commits', view?.path)" :prepend-icon="mdiHistory" size="small" variant="text" class="hidden sm:flex" :text="tg('History')" />
          <v-btn :href="link('raw', view?.path)" target="_blank" size="small" variant="text" class="hidden sm:flex" :text="t('Raw')" />
          <v-btn :href="`${link('raw', view?.path)}?download`" :icon="mdiDownload" size="small" variant="text" class="hidden sm:flex" :aria-label="t('Download')" :title="t('Download')" />
          <v-menu location="bottom end">
            <template #activator="{ props: menu }">
              <v-btn v-bind="menu" :icon="mdiDotsVertical" size="small" variant="text" class="sm:hidden" :aria-label="t('More')" :title="t('More')" />
            </template>
            <v-list density="compact" slim>
              <v-list-item :to="link('commits', view?.path)" :prepend-icon="mdiHistory" :title="tg('History')" />
              <v-list-item :href="link('raw', view?.path)" target="_blank" :prepend-icon="mdiFileOutline" :title="t('Raw')" />
              <v-list-item :href="`${link('raw', view?.path)}?download`" :prepend-icon="mdiDownload" :title="t('Download')" />
              <v-list-item v-if="canEdit && !blaming" :prepend-icon="mdiDeleteOutline" base-color="error" :title="t('Delete this file')" @click="deleting = true" />
            </v-list>
          </v-menu>
        </div>
        <div v-else-if="view" class="flex items-center gap-1 ml-auto">
          <v-menu v-if="canEdit" location="bottom end">
            <template #activator="{ props: menu }">
              <v-btn v-bind="menu" :icon="mdiFilePlusOutline" size="small" variant="text" :aria-label="t('Add a file')" :title="t('Add a file')" />
            </template>
            <v-list density="compact" slim>
              <v-list-item :to="`${link('edit', view.path)}?new`" :prepend-icon="mdiFilePlusOutline" :title="t('New file')" />
              <v-list-item :prepend-icon="mdiUpload" :title="t('Upload files')" @click="uploading = true" />
            </v-list>
          </v-menu>
          <v-btn :to="{ path: repoPath(owner, name, 'search'), query: { ref: view.ref } }" :icon="mdiMagnify" size="small" variant="text" :aria-label="t('Search the code')" :title="t('Search the code')" />
          <v-btn :to="repoPath(owner, name, 'branches')" :prepend-icon="mdiSourceBranch" size="small" variant="text" :text="String(repo.branches.length)" :aria-label="t('{count} branch | {count} branches', repo.branches.length)" :title="t('{count} branch | {count} branches', repo.branches.length)" />
          <v-btn :to="repoPath(owner, name, 'releases')" :icon="mdiPackageVariantClosed" size="small" variant="text" :aria-label="tg('Releases')" :title="tg('Releases')" />
          <v-btn :to="repoPath(owner, name, 'tags')" :prepend-icon="mdiTagOutline" size="small" variant="text" :text="String(repo.tags.length)" :aria-label="t('{count} tag | {count} tags', repo.tags.length)" :title="t('{count} tag | {count} tags', repo.tags.length)" />
          <v-menu location="bottom end">
            <template #activator="{ props: menu }">
              <v-btn v-bind="menu" :icon="mdiDownload" size="small" variant="text" :aria-label="t('Download {ref}', { ref: view.ref })" :title="t('Download {ref}', { ref: view.ref })" />
            </template>
            <v-list density="compact" slim>
              <v-list-subheader :title="t('Download {ref}', { ref: view.ref })" />
              <v-list-item :href="archive('zip')" :title="t('ZIP')" />
              <v-list-item :href="archive('tar.gz')" :title="t('tar.gz')" />
            </v-list>
          </v-menu>
        </div>
      </div>

      <div v-if="view?.last" class="flex items-center gap-2 px-4 py-2 hairline-b text-body-small min-w-0">
        <span class="font-500 shrink-0">{{ view.last.author }}</span>
        <nuxt-link :to="repoPath(owner, name, 'commit', view.last.sha)" class="text-medium-emphasis no-underline truncate">
          {{ view.last.subject }}
        </nuxt-link>
        <v-spacer />
        <nuxt-link :to="repoPath(owner, name, 'commit', view.last.sha)" class="hidden sm:inline font-code text-medium-emphasis no-underline hover:underline shrink-0">{{ view.last.sha.slice(0, 7) }}</nuxt-link>
        <span class="text-medium-emphasis shrink-0" :title="fullDate(view.last.date)">{{ timeAgo(view.last.date) }}</span>
        <nuxt-link v-if="home && about" :to="link('commits')" class="flex items-center gap-1 text-medium-emphasis no-underline hover:text-primary shrink-0">
          <i class="i-mdiHistory size-4" />{{ t('{count} commit | {count} commits', { count: about.commits.toLocaleString(locale) }, about.commits) }}
        </nuxt-link>
      </div>

      <v-alert v-if="error" type="warning" variant="tonal" class="m-4 flex-none" :text="errorMessage(error)" />
      <blame-view v-else-if="blob && blaming" class="flex-1 min-h-0" :owner="owner" :name="name" :spec="spec" />
      <template v-else-if="blob">
        <code-view v-if="items.length" :key="blob.sha" class="flex-1 min-h-0" :items="items" :selected-lines="lines" @select="onLines" />
        <div v-else-if="IMAGE.test(view!.path)" class="flex-1 overflow-auto p-6 flex justify-center items-start">
          <img :src="link('raw', view!.path)" :alt="view!.path" class="max-w-full">
        </div>
        <v-empty-state
          v-else :icon="mdiFileOutline" :headline="blob.binary ? t('Binary file') : t('File too big to show')"
          :text="t('{size}. Download it, or open it raw.', { size: formatBytes(blob.size) })"
        />
      </template>
      <div v-else-if="view" ref="listing" class="relative flex-1 overflow-auto">
        <div v-if="canEdit && isOverDropZone" class="drop-hint absolute inset-2 z-1 flex items-center justify-center rounded-xl text-title-medium text-primary pointer-events-none">
          {{ t('Drop to upload into {folder}', { folder: view.path || t('the top folder') }) }}
        </div>
        <div class="folder" :class="{ 'folder--home': home }">
          <div class="min-w-0">
            <!-- Plain links, not v-list-items: a folder can hold hundreds (git/git's top has 563), and each list item was 1 KB
                 of markup with its own copy of the icon, which made the page 620 KB and its render the server's heaviest. -->
            <nav @click="followLink">
              <template v-for="e in view.entries" :key="e.name">
                <span v-if="e.type === 'commit'" class="flex items-center gap-3 min-h-10 px-4 hairline-b text-body-medium text-disabled wrap-anywhere">
                  <i class="i-mdiFolderArrowRightOutline size-5 flex-none" />{{ e.name }}
                </span>
                <a
                  v-else :href="link(e.type === 'tree' ? 'tree' : 'blob', view.path ? `${view.path}/${e.name}` : e.name)"
                  class="entry flex items-center gap-3 min-h-10 px-4 hairline-b text-body-medium text-on-surface no-underline hover:bg-on-surface/4 focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-primary focus-visible:outline-offset--2"
                >
                  <i :class="e.type === 'tree' ? 'i-mdiFolder text-primary opacity-70' : 'i-mdiFileOutline text-medium-emphasis'" class="size-5 flex-none" />
                  <span class="entry-name wrap-anywhere">{{ e.name }}</span>
                  <template v-if="lastOf[e.name]">
                    <span class="entry-subject truncate text-body-small text-medium-emphasis" :title="`${lastOf[e.name]!.subject}\n${lastOf[e.name]!.sha.slice(0, 7)} · ${lastOf[e.name]!.author}`">{{ lastOf[e.name]!.subject }}</span>
                    <span class="ml-auto shrink-0 text-body-small text-medium-emphasis" :title="fullDate(lastOf[e.name]!.date)">{{ timeAgo(lastOf[e.name]!.date) }}</span>
                  </template>
                </a>
              </template>
            </nav>
            <!-- eslint-disable-next-line vue/no-v-html -- sanitized on the server (server/utils/markdown.ts) -->
            <article v-if="view.readme" v-highlight class="markdown-body px-6 py-4 max-w-[60rem]" v-html="view.readme.html" />
          </div>
          <aside v-if="home && about" class="about flex flex-col gap-6 p-4 text-body-medium">
            <section v-if="about.releases" class="flex flex-col gap-2">
              <nuxt-link :to="repoPath(owner, name, 'releases')" class="text-title-small text-on-surface no-underline hover:text-primary">
                {{ tg('Releases') }} <span class="text-medium-emphasis">{{ about.releases.count }}</span>
              </nuxt-link>
              <nuxt-link :to="repoPath(owner, name, 'releases')" class="flex items-start gap-2 no-underline text-on-surface group">
                <i class="i-mdiTagOutline size-5 text-success mt-0.5 flex-none" />
                <span class="min-w-0">
                  <span class="font-500 group-hover:text-primary break-words">{{ about.releases.latest.title || about.releases.latest.tag }}</span>
                  <span class="block text-body-small text-medium-emphasis">{{ t('{tag} · latest · {createdAt}', { tag: about.releases.latest.tag, createdAt: dates.ago(about.releases.latest.createdAt) }) }}</span>
                </span>
              </nuxt-link>
            </section>
            <section v-if="about.languages.length" class="flex flex-col gap-2">
              <h2 class="text-title-small">
                {{ t('Languages') }}
              </h2>
              <div class="flex h-2 rounded-full overflow-hidden gap-px" role="img" :aria-label="about.languages.map(l => `${l.name} ${l.percent}%`).join(', ')">
                <span v-for="l in about.languages" :key="l.name" :style="{ background: l.color, width: `${l.percent}%` }" class="min-w-[2px]" />
              </div>
              <ul class="flex flex-wrap gap-x-4 gap-y-1 text-body-small p-0 m-0 list-none">
                <li v-for="l in about.languages" :key="l.name" class="flex items-center gap-1.5">
                  <span class="size-2 rounded-full flex-none" :style="{ background: l.color }" />
                  <span class="font-500">{{ l.name }}</span>
                  <span class="text-medium-emphasis">{{ l.percent }}%</span>
                </li>
              </ul>
            </section>
          </aside>
        </div>
      </div>
    </section>
    <template v-if="canEdit && view">
      <commit-dialog
        v-if="blob" v-model="deleting" :repo="repo" :branch="view.ref" :parent="view.commit" :title="t('Delete this file')"
        :default-message="tg('Delete {name}', { name: view.path.split('/').at(-1) })" :changes="() => [{ path: view!.path, content: null }]"
        @done="(to, isNew) => committed(to, isNew, view!.path.split('/').slice(0, -1).join('/'))"
      />
      <commit-dialog
        v-model="uploading" :repo="repo" :branch="view.ref" :parent="view.commit" :title="t('Upload files')"
        :default-message="uploads.length === 1 ? t('Add {name}', { name: uploads[0]!.name }) : t('Add files')" :changes="uploadChanges"
        @done="(to, isNew) => committed(to, isNew, uploadInto)"
      >
        <v-file-input v-model="uploads" multiple chips :label="t('Into {folder}', { folder: uploadInto || t('the top folder') })" prepend-icon="" :prepend-inner-icon="mdiUpload" :hint="tg('Up to 25 MB at a time')" persistent-hint />
      </commit-dialog>
      <commit-dialog
        v-if="treeChange" v-model="changing" :repo="repo" :branch="view.ref" :parent="view.commit"
        :title="treeChange.action === 'move' ? t('Move into {folder}', { folder: treeChange.to || t('the top folder') }) : treeChange.action === 'delete' ? (treeChange.dir ? t('Delete this folder') : t('Delete this file')) : (treeChange.dir ? t('Rename or move this folder') : t('Rename or move this file'))"
        :default-message="treeChange.action === 'move' ? t('Move {what} to {folder}', { what: movedText(treeChange), folder: treeChange.to || t('the top folder') }) : treeChange.action === 'delete' ? t('Delete {path}', { path: treeChange.path }) : t('Move {path} to {to}', { path: treeChange.path, to: treeChange.to })"
        :changes="treeChanges" @done="treeChanged"
      >
        <v-text-field
          v-if="treeChange.action === 'rename'" v-model="treeChange.to" :label="t('New path')" class="font-code" autofocus
          :hint="treeChange.dir ? t('{count} file moves with it | {count} files move with it', touched(treeChange).length) : t('A / makes folders')" persistent-hint
        />
        <p v-else-if="treeChange.action === 'move'" class="text-body-medium">
          {{ treeChange.items!.map(i => i.path + (i.dir ? '/' : '')).join(', ') }} → {{ treeChange.to ? `${treeChange.to}/` : t('the top folder') }}
          <span class="text-medium-emphasis">({{ filesText(treeChange.items!.flatMap(i => touched(i)).length) }})</span>
        </p>
        <v-alert
          v-else type="warning" variant="tonal" density="compact"
          :text="treeChange.dir ? t('{count} file in {path} goes, in one commit. | {count} files in {path} go, in one commit.', { count: touched(treeChange).length, path: treeChange.path }, touched(treeChange).length) : t('{path} goes, in one commit.', { path: treeChange.path })"
        />
      </commit-dialog>
    </template>
  </div>
</template>

<style scoped>
/* The top folder: the about column beside the files on wide screens, under the README on narrower ones. */
.folder--home {
  display: grid;
}
.folder--home .about {
  border-top: thin solid rgba(var(--v-border-color), var(--v-border-opacity));
}
@media (min-width: 1545px) {
  .folder--home {
    grid-template-columns: minmax(0, 1fr) 18rem;
    align-items: start;
  }
  .folder--home .about {
    position: sticky;
    top: 0;
    border-top: 0;
  }
}
/* A row: the name, its last commit's subject from a third of the way across, the date at the end (phones: no subject).
   The name's width is set before the commits arrive, so nothing moves when they do. */
.entry-name {
  min-width: 0;
}
.entry-subject {
  display: none;
}
@media (min-width: 840px) {
  .entry-name {
    flex: 0 0 32%;
  }
  .entry-subject {
    display: block;
    flex: 1 1 0;
    min-width: 0;
  }
}
.drop-hint {
  outline: 2px dashed rgb(var(--v-theme-primary));
  background: rgba(var(--v-theme-surface), 0.85);
}
</style>

<i18n lang="json">
{
  "en": {
    "A / makes folders": "A / makes folders",
    "Add a file": "Add a file",
    "Add files": "Add files",
    "Add {name}": "Add {name}",
    "Binary file": "Binary file",
    "Blame": "Blame",
    "Copy path": "Copy path",
    "Delete this file": "Delete this file",
    "Delete this folder": "Delete this folder",
    "Delete {path}": "Delete {path}",
    "Delete…": "Delete…",
    "Download": "Download",
    "Download {ref}": "Download {ref}",
    "Drop to upload into {folder}": "Drop to upload into {folder}",
    "Edit this file": "Edit this file",
    "File too big to show": "File too big to show",
    "Into {folder}": "Into {folder}",
    "Languages": "Languages",
    "More": "More",
    "Move into {folder}": "Move into {folder}",
    "Move {path} to {to}": "Move {path} to {to}",
    "Move {what} to {folder}": "Move {what} to {folder}",
    "New file": "New file",
    "New path": "New path",
    "Path": "Path",
    "Path copied": "Path copied",
    "Push a branch to it and its files show up here.": "Push a branch to it and its files show up here.",
    "Raw": "Raw",
    "Rename or move this file": "Rename or move this file",
    "Rename or move this folder": "Rename or move this folder",
    "Rename…": "Rename…",
    "Search the code": "Search the code",
    "This repository is empty": "This repository is empty",
    "Upload": "Upload",
    "Upload files": "Upload files",
    "ZIP": "ZIP",
    "tar.gz": "tar.gz",
    "the top folder": "the top folder",
    "{count} branch | {count} branches": "{count} branch | {count} branches",
    "{count} commit | {count} commits": "{count} commit | {count} commits",
    "{count} file in {path} goes, in one commit. | {count} files in {path} go, in one commit.": "{count} file in {path} goes, in one commit. | {count} files in {path} go, in one commit.",
    "{count} file moves with it | {count} files move with it": "{count} file moves with it | {count} files move with it",
    "{count} file | {count} files": "{count} file | {count} files",
    "{count} tag | {count} tags": "{count} tag | {count} tags",
    "{name} and {count} more": "{name} and {count} more",
    "{path} goes, in one commit.": "{path} goes, in one commit.",
    "{size}. Download it, or open it raw.": "{size}. Download it, or open it raw.",
    "{tag} · latest · {createdAt}": "{tag} · latest · {createdAt}"
  },
  "sl": {
    "A / makes folders": "Znak / ustvari mape",
    "Add a file": "Dodaj datoteko",
    "Add files": "Dodaj datoteke",
    "Add {name}": "Dodaj {name}",
    "Binary file": "Binarna datoteka",
    "Blame": "Avtorstvo",
    "Copy path": "Kopiraj pot",
    "Delete this file": "Izbriši to datoteko",
    "Delete this folder": "Izbriši to mapo",
    "Delete {path}": "Izbriši {path}",
    "Delete…": "Izbriši …",
    "Download": "Prenesi",
    "Download {ref}": "Prenesi {ref}",
    "Drop to upload into {folder}": "Spustite za nalaganje v {folder}",
    "Edit this file": "Uredi to datoteko",
    "File too big to show": "Datoteka je prevelika za prikaz",
    "Into {folder}": "V {folder}",
    "Languages": "Jeziki",
    "More": "Več",
    "Move into {folder}": "Premakni v {folder}",
    "Move {path} to {to}": "Premakni {path} v {to}",
    "Move {what} to {folder}": "Premakni {what} v {folder}",
    "New file": "Nova datoteka",
    "New path": "Nova pot",
    "Path": "Pot",
    "Path copied": "Pot kopirana",
    "Push a branch to it and its files show up here.": "Potisnite vanj vejo in njene datoteke se prikažejo tukaj.",
    "Raw": "Surovo",
    "Rename or move this file": "Preimenuj ali premakni to datoteko",
    "Rename or move this folder": "Preimenuj ali premakni to mapo",
    "Rename…": "Preimenuj …",
    "Search the code": "Išči po kodi",
    "This repository is empty": "Ta repozitorij je prazen",
    "Upload": "Naloži",
    "Upload files": "Naloži datoteke",
    "ZIP": "ZIP",
    "tar.gz": "tar.gz",
    "the top folder": "vrhnjo mapo",
    "{count} branch | {count} branches": "{count} veja | {count} veji | {count} veje | {count} vej",
    "{count} commit | {count} commits": "{count} commit | {count} commita | {count} commiti | {count} commitov",
    "{count} file in {path} goes, in one commit. | {count} files in {path} go, in one commit.": "Izbriše se {count} datoteka v {path}, v enem commitu. | Izbrišeta se {count} datoteki v {path}, v enem commitu. | Izbrišejo se {count} datoteke v {path}, v enem commitu. | Izbriše se {count} datotek v {path}, v enem commitu.",
    "{count} file moves with it | {count} files move with it": "Z njo se premakne {count} datoteka | Z njo se premakneta {count} datoteki | Z njo se premaknejo {count} datoteke | Z njo se premakne {count} datotek",
    "{count} file | {count} files": "{count} datoteka | {count} datoteki | {count} datoteke | {count} datotek",
    "{count} tag | {count} tags": "{count} značka | {count} znački | {count} značke | {count} značk",
    "{name} and {count} more": "{name} in še {count}",
    "{path} goes, in one commit.": "{path} se izbriše v enem commitu.",
    "{size}. Download it, or open it raw.": "{size}. Prenesite jo ali jo odprite surovo.",
    "{tag} · latest · {createdAt}": "{tag} · najnovejša · {createdAt}"
  }
}
</i18n>
