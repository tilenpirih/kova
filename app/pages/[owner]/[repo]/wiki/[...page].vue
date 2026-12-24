<script setup lang="ts">
import type { Commit, Repo } from '#shared/types/git'
import { mdiBookOpenPageVariantOutline, mdiCheck, mdiContentCopy, mdiDeleteOutline, mdiFileDocumentOutline, mdiHistory, mdiMagnify, mdiPencilOutline, mdiPlus } from '@mdi/js'

// /owner/repo/wiki/<Page>: the repo's wiki (server/utils/wiki.ts), Home when no page is named. What's shown is in the
// URL: ?edit, ?new (a new page, ?title= to name it), ?history, ?at=<sha> (the page as it was then).
const props = defineProps<{ repo: Repo }>()

const { owner, name } = props.repo
const api = `/api/repos/${owner}/${name}/wiki`
const route = useRoute()
const dates = useDates()
const canWrite = props.repo.access !== 'read' && !props.repo.archived

const slug = computed(() => [route.params.page ?? []].flat().join('/') || 'Home')
const mode = computed(() => route.query.new !== undefined ? 'new' : route.query.edit !== undefined ? 'edit' : route.query.history !== undefined ? 'history' : 'view')
const pathOf = (page: string) => repoPath(owner, name, 'wiki', page === 'Home' ? undefined : page)
const apiOf = (page: string) => `${api}/${page.split('/').map(encodeURIComponent).join('/')}`
const go = (query: Record<string, string | undefined>, page = slug.value) => navigateTo({ path: pathOf(page), query })

// ?q= searches the pages' titles and text (in the URL, to link to).
const q = computed(() => String(route.query.q ?? ''))
const typed = ref(q.value)
// The field's ✕ makes it null.
watch(refDebounced(typed, 300), t => (t ?? '').trim() !== q.value && navigateTo({ path: route.path, query: t?.trim() ? { q: t.trim() } : {} }, { replace: true }))
interface Found { slug: string, title: string, folder: string, matches: { line: number, text: string }[] }
const { data: wiki, refresh: refreshList } = await useLiveFetch<{ head: string | null, pages: { slug: string, title: string, folder: string }[], results: Found[] | null }>(api, { query: computed(() => (q.value ? { q: q.value } : {})) })
// The sidebar: pages at the top, then each folder's under its name.
const folders = computed(() => Map.groupBy(wiki.value?.pages ?? [], p => p.folder))
interface Page { slug: string, title: string, markdown: string, html: string, head: string | null, at: string | null, last: Commit | null }
// A page that isn't there yet (error) is an empty state that offers to write it, not an error page.
const { data: page, error, refresh: refreshPage } = await useLiveFetch<Page>(() => apiOf(slug.value), { query: computed(() => ({ at: route.query.at })) })
const { data: history } = useFetch<{ history: Commit[] }>(() => apiOf(slug.value), {
  query: { history: '' },
  immediate: mode.value === 'history',
  watch: [() => mode.value === 'history' && slug.value],
})
useHead({ title: () => `${page.value?.title ?? slug.value.replace(/-/g, ' ')} · Wiki · ${owner}/${name}` })

// Editing: a copy of the page, saved as one commit; `base` lets the server refuse if someone saved meanwhile.
const draft = reactive({ title: '', content: '', message: '' })
// The commit's message when none is given, in the writer's language (the server's own is English, for the API).
const defaultMessage = computed(() => mode.value === 'new' ? t('Create {title}', { title: draft.title }) : t('Update {title}', { title: draft.title }))
const saving = ref(false)
watch(mode, m => {
  if (m === 'edit' && page.value)
    Object.assign(draft, { title: page.value.title, content: page.value.markdown, message: '' })
  if (m === 'new')
    Object.assign(draft, { title: String(route.query.title ?? ''), content: '', message: '' })
}, { immediate: true })
const saved = useUnsaved(() => mode.value === 'new' ? !!draft.content : mode.value === 'edit' && !!page.value && (draft.content !== page.value.markdown || draft.title !== page.value.title))
async function save() {
  if (saving.value || !draft.title.trim())
    return
  saving.value = true
  try {
    const { slug: to } = mode.value === 'new'
      ? await $fetch<{ slug: string }>(api, { method: 'POST', body: { ...draft, message: draft.message.trim() || defaultMessage.value } })
      : await $fetch<{ slug: string }>(apiOf(slug.value), { method: 'PUT', body: { ...draft, message: draft.message.trim() || defaultMessage.value, base: page.value?.head ?? null } })
    saved()
    await go({}, to)
    await Promise.all([refreshList(), refreshPage()])
  }
  catch (e) {
    toast.error(e)
  }
  saving.value = false
}
async function remove() {
  if (!await confirmed({ title: t('Delete {title}?', { title: page.value!.title }), text: t('Its history stays in the wiki\'s git repository.'), action: t('Delete') }))
    return
  try {
    await $fetch(apiOf(slug.value), { method: 'DELETE' })
    saved()
    await go({}, 'Home')
    await refreshList()
  }
  catch (e) {
    toast.error(e)
  }
}

const cloneUrl = `${useRequestURL({ xForwardedHost: true, xForwardedProto: true }).origin}/${owner}/${name}.wiki.git`
const { copy, copied } = useClipboard({ copiedDuring: 1500 })
</script>

<template>
  <div class="overflow-auto">
    <div class="page-container py-6 flex flex-col gap-4">
      <!-- Writing a page -->
      <v-form v-if="mode === 'new' || mode === 'edit'" class="flex flex-col gap-3" @submit.prevent="save">
        <v-text-field
          v-model="draft.title" :label="t('Title')" :hint="t('Also its address: spaces become hyphens; Guides/Setup puts it in a folder')" persistent-hint
          :autofocus="mode === 'new'"
        />
        <markdown-editor v-model="draft.content" :owner="owner" :repo="name" wiki :rows="18" :placeholder="t('Write in markdown. [[Another page]] links to it.')" @submit="save" />
        <v-text-field v-model="draft.message" :label="t('What changed')" :placeholder="defaultMessage" hide-details />
        <div class="flex flex-wrap gap-2">
          <v-btn type="submit" color="primary" :loading="saving" :disabled="!draft.title.trim()" :text="t('Save page')" />
          <v-btn variant="text" :text="t('Cancel')" @click="go({})" />
          <v-spacer />
          <v-btn v-if="mode === 'edit'" :prepend-icon="mdiDeleteOutline" color="error" variant="text" :text="t('Delete page')" @click="remove" />
        </div>
      </v-form>

      <!-- No wiki yet -->
      <v-empty-state
        v-else-if="!wiki?.head" :icon="mdiBookOpenPageVariantOutline" :headline="t('This wiki has no pages yet')"
        :text="canWrite ? t('Write down how things work: guides, decisions, notes. Each page is a markdown file in a git repository of its own.') : t('No one has written anything here yet.')"
      >
        <template v-if="canWrite" #actions>
          <v-btn color="primary" :prepend-icon="mdiPlus" :text="t('Create the first page')" @click="go({ new: '', title: t('Home') })" />
        </template>
      </v-empty-state>

      <div v-else class="grid gap-6 md:grid-cols-[1fr_16rem]">
        <div class="flex flex-col gap-3 min-w-0">
          <!-- Search results -->
          <template v-if="wiki.results">
            <h1 class="text-headline-small">
              {{ t('{count} page has “{text}” | {count} pages have “{text}”', { count: wiki.results.length, text: q }, wiki.results.length) }}
            </h1>
            <v-list class="py-0 rounded-lg hairline">
              <v-list-item
                v-for="r in wiki.results" :key="r.slug" :to="pathOf(r.slug)" class="hairline-b"
                :title="r.folder ? `${r.folder.replace(/-/g, ' ')} / ${r.title}` : r.title"
              >
                <v-list-item-subtitle v-for="m in r.matches" :key="m.line" class="font-code text-body-small">
                  {{ m.line }}: {{ m.text.trim() }}
                </v-list-item-subtitle>
              </v-list-item>
            </v-list>
          </template>
          <!-- A page that doesn't exist (a [[link]] to one not written yet) -->
          <v-empty-state
            v-else-if="error || !page" :icon="mdiFileDocumentOutline" :headline="t('No page {title} yet', { title: slug.replace(/-/g, ' ') })"
            :text="canWrite ? t('Links can point at a page before it exists.') : undefined"
          >
            <template v-if="canWrite" #actions>
              <v-btn color="primary" :prepend-icon="mdiPlus" :text="t('Create {title}', { title: slug.replace(/-/g, ' ') })" @click="go({ new: '', title: slug.replace(/-/g, ' ') })" />
            </template>
          </v-empty-state>

          <template v-else>
            <div class="flex flex-wrap items-center gap-2">
              <h1 class="text-headline-small flex-1 min-w-48">
                {{ page.title }}
              </h1>
              <page-outline v-if="mode !== 'history'" :html="page.html" label />
              <v-btn :prepend-icon="mdiHistory" variant="text" :text="mode === 'history' ? t('Page') : t('History')" @click="go(mode === 'history' ? {} : { history: '' })" />
              <v-btn v-if="canWrite && !page.at" :prepend-icon="mdiPencilOutline" variant="tonal" :text="t('Edit')" @click="go({ edit: '' })" />
              <v-btn v-if="canWrite" :prepend-icon="mdiPlus" color="primary" variant="tonal" :text="t('New page')" @click="go({ new: '' })" />
            </div>
            <p v-if="page.last" class="text-body-small text-medium-emphasis">
              <span :title="dates.datetime(page.last.date)">{{ page.at ? t('{name} wrote this version {when}', { name: page.last.author, when: dates.ago(page.last.date) }) : t('{name} edited this page {when}', { name: page.last.author, when: dates.ago(page.last.date) }) }}</span>
            </p>
            <v-alert v-if="page.at" type="info" variant="tonal" density="compact">
              {{ t('The page as it was then.') }}
              <a class="text-primary cursor-pointer" @click="go({})">{{ t('See it as it is now') }}</a>
            </v-alert>

            <v-list v-if="mode === 'history'" class="py-0 rounded-lg hairline">
              <v-list-item
                v-for="c in history?.history ?? []" :key="c.sha" :title="c.subject" class="hairline-b"
                :subtitle="`${c.author} · ${dates.ago(c.date)}`" @click="go({ at: c.sha })"
              >
                <template #append>
                  <code class="text-body-small text-medium-emphasis">{{ c.sha.slice(0, 7) }}</code>
                </template>
              </v-list-item>
            </v-list>
            <!-- eslint-disable-next-line vue/no-v-html -- sanitized on the server (server/utils/markdown.ts) -->
            <div v-else v-highlight class="markdown-body" v-html="page.html" />
          </template>
        </div>

        <aside class="flex flex-col gap-3 self-start">
          <v-card variant="outlined" class="border-outline-variant">
            <v-card-title class="text-title-small">
              {{ t('Pages') }}
            </v-card-title>
            <div class="px-3 pb-2">
              <v-text-field v-model="typed" :prepend-inner-icon="mdiMagnify" data-search :placeholder="t('Search the wiki')" density="compact" hide-details clearable />
            </div>
            <v-list density="compact" class="py-0" nav role="group">
              <template v-for="[folder, list] in folders" :key="folder">
                <v-list-subheader v-if="folder" class="min-h-7">
                  {{ folder.replace(/-/g, ' ') }}
                </v-list-subheader>
                <v-list-item
                  v-for="p in list" :key="p.slug" :title="p.title" :active="p.slug === slug" :class="{ 'pl-6': folder }"
                  :to="pathOf(p.slug)"
                />
              </template>
            </v-list>
          </v-card>
          <v-text-field
            :model-value="cloneUrl" :label="t('Clone this wiki')" readonly density="compact" hide-details class="font-code"
            :append-inner-icon="copied ? mdiCheck : mdiContentCopy" @click:append-inner="copy(cloneUrl)"
          />
        </aside>
      </div>
    </div>
  </div>
</template>
