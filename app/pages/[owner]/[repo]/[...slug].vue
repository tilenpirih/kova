<script setup lang="ts">
import type { CodeViewItem, CodeViewLineSelection } from '@pierre/diffs'
import type { Repo, RepoView } from '#shared/types/git'
import { mdiAccountDetailsOutline, mdiCodeTags, mdiDownload, mdiFileOutline, mdiFolder, mdiHistory, mdiSourceBranch, mdiSourceRepository, mdiTagOutline } from '@mdi/js'

const props = defineProps<{ repo: Repo }>()

// The code: /owner/repo (the default branch), /owner/repo/tree/<ref>/<path> and /blob/<ref>/<path>. Either prefix
// opens files and directories alike; the path decides. /blame/<ref>/<path> shows a file's lines with their commits.
// One page for the whole repo, so the file tree keeps its state.
definePageMeta({
  // /owner/repo itself: without the alias the parent page matches it alone (it outranks an optional catch-all).
  alias: '/:owner()/:repo()',
  key: route => `${route.params.owner}/${route.params.repo}`,
  validate: route => ['', 'tree', 'blob', 'blame'].includes([route.params.slug].flat()[0] ?? ''),
})

const route = useRoute()
const router = useRouter()
const { owner, name } = props.repo
const api = `/api/repos/${owner}/${name}`

const spec = computed(() => [route.params.slug].flat().slice(1).join('/') || props.repo.defaultBranch || '')
const blaming = computed(() => [route.params.slug].flat()[0] === 'blame')
const { data: view, error, status } = await useFetch<RepoView>(`${api}/view`, { query: { spec }, immediate: Boolean(spec.value) })
// The tree's paths load in the browser only (it's client-side), once per commit.
const { data: files } = useFetch<string[]>(`${api}/files`, { query: { commit: computed(() => view.value?.commit) }, server: false, immediate: Boolean(view.value) })
useHead({ title: () => view.value?.path ? `${view.value.path} · ${owner}/${name}` : `${owner}/${name}` })

const link = (kind: 'tree' | 'blob' | 'blame' | 'raw' | 'commits', path?: string, ref = view.value?.ref) => repoPath(owner, name, kind, ref, path)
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

const size = (bytes: number) => bytes < 1024 ? `${bytes} B` : bytes < 1024 ** 2 ? `${(bytes / 1024).toFixed(1)} KB` : `${(bytes / 1024 ** 2).toFixed(1)} MB`
</script>

<template>
  <v-empty-state
    v-if="!repo.defaultBranch" :icon="mdiSourceRepository" headline="This repository is empty"
    text="Push a branch to it and its files show up here."
  />
  <div v-else class="flex">
    <aside class="hidden md:flex w-72 shrink-0 flex-col hairline-r">
      <div class="p-2">
        <ref-select :repo="repo" :current="view?.ref" @change="onRefChange" />
      </div>
      <repo-tree v-if="files" class="flex-1 min-h-0" :paths="files" :selected="treeSelected" @select="onTreeSelect" />
    </aside>

    <section class="flex-1 min-w-0 flex flex-col relative">
      <v-progress-linear v-if="status === 'pending'" indeterminate absolute />
      <div class="flex flex-wrap items-center gap-x-2 gap-y-1 px-4 py-2 hairline-b min-h-14">
        <ref-select class="md:hidden w-full" :repo="repo" :current="view?.ref" @change="onRefChange" />
        <nav class="flex flex-wrap items-center gap-1 text-title-small min-w-0" aria-label="Path">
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
        <v-spacer />
        <template v-if="blob">
          <span class="text-body-small text-medium-emphasis">{{ size(blob.size) }}</span>
          <v-btn v-if="blaming" :to="link('blob', view?.path)" :prepend-icon="mdiCodeTags" size="small" variant="text" text="Code" />
          <v-btn v-else-if="blob.content != null" :to="link('blame', view?.path)" :prepend-icon="mdiAccountDetailsOutline" size="small" variant="text" text="Blame" />
          <v-btn :to="link('commits', view?.path)" :prepend-icon="mdiHistory" size="small" variant="text" text="History" />
          <v-btn :href="link('raw', view?.path)" target="_blank" size="small" variant="text" text="Raw" />
          <v-btn :href="`${link('raw', view?.path)}?download`" :icon="mdiDownload" size="small" variant="text" aria-label="Download" />
        </template>
        <template v-else-if="view">
          <v-btn :to="repoPath(owner, name, 'branches')" :prepend-icon="mdiSourceBranch" size="small" variant="text" :text="String(repo.branches.length)" :aria-label="`${repo.branches.length} branches`" />
          <v-btn :to="repoPath(owner, name, 'tags')" :prepend-icon="mdiTagOutline" size="small" variant="text" :text="String(repo.tags.length)" :aria-label="`${repo.tags.length} tags`" />
          <v-menu location="bottom end">
            <template #activator="{ props: menu }">
              <v-btn v-bind="menu" :icon="mdiDownload" size="small" variant="text" :aria-label="`Download ${view.ref}`" />
            </template>
            <v-list density="compact" slim>
              <v-list-subheader :title="`Download ${view.ref}`" />
              <v-list-item :href="archive('zip')" title="ZIP" />
              <v-list-item :href="archive('tar.gz')" title="tar.gz" />
            </v-list>
          </v-menu>
        </template>
      </div>

      <div v-if="view?.last" class="flex items-center gap-2 px-4 py-2 hairline-b text-body-small min-w-0">
        <span class="font-500 shrink-0">{{ view.last.author }}</span>
        <nuxt-link :to="repoPath(owner, name, 'commit', view.last.sha)" class="text-medium-emphasis no-underline truncate">
          {{ view.last.subject }}
        </nuxt-link>
        <v-spacer />
        <span class="text-medium-emphasis shrink-0" :title="fullDate(view.last.date)">{{ timeAgo(view.last.date) }}</span>
      </div>

      <v-alert v-if="error" type="warning" variant="tonal" class="m-4 flex-none" :text="error.statusMessage || 'Not found'" />
      <blame-view v-else-if="blob && blaming" class="flex-1 min-h-0" :owner="owner" :name="name" :spec="spec" />
      <template v-else-if="blob">
        <code-view v-if="items.length" :key="blob.sha" class="flex-1 min-h-0" :items="items" :selected-lines="lines" @select="onLines" />
        <div v-else-if="IMAGE.test(view!.path)" class="flex-1 overflow-auto p-6 flex justify-center items-start">
          <img :src="link('raw', view!.path)" :alt="view!.path" class="max-w-full">
        </div>
        <v-empty-state
          v-else :icon="mdiFileOutline" :headline="blob.binary ? 'Binary file' : 'File too big to show'"
          :text="`${size(blob.size)}. Download it, or open it raw.`"
        />
      </template>
      <div v-else-if="view" class="flex-1 overflow-auto">
        <v-list density="compact" class="py-0">
          <v-list-item
            v-for="e in view.entries" :key="e.name" :to="link(e.type === 'tree' ? 'tree' : 'blob', view.path ? `${view.path}/${e.name}` : e.name)"
            :disabled="e.type === 'commit'" :prepend-icon="e.type === 'tree' ? mdiFolder : mdiFileOutline" :title="e.name" class="hairline-b"
          />
        </v-list>
        <!-- eslint-disable-next-line vue/no-v-html -- sanitized on the server (server/utils/markdown.ts) -->
        <article v-if="view.readme" class="markdown-body px-6 py-4 max-w-[60rem]" v-html="view.readme.html" />
      </div>
    </section>
  </div>
</template>
