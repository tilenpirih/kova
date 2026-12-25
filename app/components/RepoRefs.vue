<script setup lang="ts">
import type { RefDetail, Repo } from '#shared/types/git'
import { mdiDeleteOutline, mdiDeleteSweepOutline, mdiDownload, mdiMagnify, mdiPencilOutline, mdiSourceBranch, mdiTagOutline } from '@mdi/js'

// A repository's branches or its tags: each with its last commit, a branch with how far it is from the default one. A
// page each (branches.vue, tags.vue): as an alias of the other, the router took going there for staying.
const props = defineProps<{ repo: Repo, kind: 'branch' | 'tag' }>()

const { owner, name } = props.repo
useHead({ title: () => `${props.kind === 'tag' ? t('Tags') : t('Branches')} · ${owner}/${name}` })

const { data: refs, refresh } = await useLiveFetch<RefDetail[]>(`/api/repos/${owner}/${name}/refs`, { query: { kind: props.kind } })
const user = useUser()
const canWrite = props.repo.access !== 'read'
async function remove(branch: string) {
  if (!await confirmed({ title: t('Delete the branch {name}?', { name: branch }), text: t('Commits that are on no other branch go with it.'), action: t('Delete') }))
    return
  try {
    await $fetch(`/api/repos/${owner}/${name}/branches/${encodeURIComponent(branch)}`, { method: 'DELETE' })
    toast.success(t('{name} deleted', { name: branch }))
    await Promise.all([refresh(), refreshNuxtData()])
  }
  catch (e) {
    toast.error(e)
  }
}

const isDefault = (r: RefDetail) => r.kind === 'branch' && r.name === props.repo.defaultBranch

// Those a pull request brought in, all at once: a repository that doesn't delete them as they merge collects them.
const merged = computed(() => (refs.value ?? []).filter(r => r.merged && !r.pull && !isDefault(r)))
const sweeping = ref(false)
async function sweep() {
  const names = merged.value.map(r => r.name)
  if (!await confirmed({ title: t('Delete {count} merged branch? | Delete {count} merged branches?', names.length), text: t('Pull requests brought in all they have: {names}. Protected ones stay.', { names: names.slice(0, 10).join(', ') + (names.length > 10 ? ' …' : '') }), action: t('Delete') }))
    return
  sweeping.value = true
  let gone = 0
  let error: unknown
  for (const branch of names)
    await $fetch(`/api/repos/${owner}/${name}/branches/${encodeURIComponent(branch)}`, { method: 'DELETE' }).then(() => gone++, e => error = e)
  if (gone)
    toast.success(t('{count} branch deleted | {count} branches deleted', gone))
  if (error)
    toast.error(error)
  sweeping.value = false
  await Promise.all([refresh(), refreshNuxtData()])
}

// One menu for every row, opened at the button pressed: a repo may have a thousand branches.
const menu = ref<{ ref: RefDetail, at: Element }>()
const menuOpen = ref(false)
function openMenu(e: Event, r: RefDetail) {
  menu.value = { ref: r, at: e.currentTarget as Element }
  menuOpen.value = true
}
const renaming = ref<{ name: string, to: string, busy: boolean }>()
const renameCommands = computed(() => {
  const [from, to] = [renaming.value?.name, renaming.value?.to || '…']
  return `git branch -m ${from} ${to}\ngit fetch origin\ngit branch -u origin/${to} ${to}` // i18n: commands
})
const renameOpen = computed({ get: () => !!renaming.value, set: open => open || (renaming.value = undefined) })
async function rename() {
  const now = renaming.value!
  now.busy = true
  try {
    const { name: to } = await $fetch<{ name: string }>(`/api/repos/${encodeURIComponent(owner)}/${name}/branches/${encodeURIComponent(now.name)}`, { method: 'PATCH', body: { name: now.to } })
    toast.success(t('{from} is {to} now', { from: now.name, to }))
    renaming.value = undefined
    await Promise.all([refresh(), refreshNuxtData()])
  }
  catch (e) {
    toast.error(e)
    now.busy = false
  }
}

const search = ref('')
const shown = computed(() => (refs.value ?? [])
  .filter(r => r.kind === props.kind && r.name.toLowerCase().includes(search.value?.toLowerCase() ?? ''))
  // The default branch first.
  .sort((a, b) => Number(b.name === props.repo.defaultBranch && b.kind === 'branch') - Number(a.name === props.repo.defaultBranch && a.kind === 'branch')))
// Drawn a hundred at a time: the search looks through them all.
const most = ref(100)
watch(search, () => most.value = 100)
const archive = (ref: string, format: 'zip' | 'tar.gz') => `${repoPath(owner, name, 'archive', ref)}.${format}`
</script>

<template>
  <div class="overflow-auto">
    <div class="page-container py-6 flex flex-col gap-3">
      <div class="flex flex-wrap items-center gap-2">
        <v-btn-toggle :model-value="kind" mandatory density="compact" variant="outlined" divided color="primary">
          <v-btn value="branch" :to="repoPath(owner, name, 'branches')" :prepend-icon="mdiSourceBranch" :text="t('{count} Branch | {count} Branches', repo.branches.length)" />
          <v-btn value="tag" :to="repoPath(owner, name, 'tags')" :prepend-icon="mdiTagOutline" :text="t('{count} Tag | {count} Tags', repo.tags.length)" />
        </v-btn-toggle>
        <v-text-field
          v-model="search" :prepend-inner-icon="mdiMagnify" data-search :placeholder="kind === 'tag' ? t('Find a tag') : t('Find a branch')" density="compact" hide-details clearable
          class="w-full sm:w-auto sm:min-w-56 sm:max-w-80"
        />
        <v-btn
          v-if="kind === 'branch' && canWrite && merged.length > 1" :prepend-icon="mdiDeleteSweepOutline" variant="outlined" :loading="sweeping" class="sm:ml-auto"
          :text="t('Delete {count} merged | Delete {count} merged', merged.length)" @click="sweep"
        />
      </div>
      <v-card variant="outlined" class="border-outline-variant">
        <!-- Plain rows (CLAUDE.md): links side by side, one menu for all. -->
        <div v-if="shown.length" @click="followLink">
          <div v-for="r in shown.slice(0, most)" :key="r.name" class="flex items-center gap-2 pl-4 pr-2 py-2.5 hairline-b">
            <div class="flex-1 min-w-0">
              <div class="flex flex-wrap items-center gap-x-3 gap-y-1">
                <a data-row :href="repoPath(owner, name, 'tree', r.name)" class="font-code text-body-medium font-500 text-primary no-underline hover:underline break-all">{{ r.name }}</a>
                <v-chip v-if="isDefault(r)" size="x-small" variant="tonal" color="primary" :text="t('Default')" />
                <span v-else-if="r.kind === 'branch'" class="text-body-small text-medium-emphasis" :title="t('Compared with {defaultBranch}', { defaultBranch: repo.defaultBranch })">
                  {{ t('{behind} behind · {ahead} ahead', { behind: r.behind, ahead: r.ahead }) }}
                </span>
                <a v-if="r.merged" :href="repoPath(owner, name, 'pull', String(r.merged))" class="flex items-center gap-1 text-body-small text-tertiary no-underline hover:underline">
                  <span class="i-mdiSourceMerge size-4" />{{ t('Merged in #{number}', { number: r.merged }) }}
                </a>
              </div>
              <div class="flex items-center gap-2 text-body-small text-medium-emphasis min-w-0 mt-1">
                <user-avatar :name="r.commit.author" :size="18" />
                <a :href="repoPath(owner, name, 'commit', r.commit.sha)" class="text-medium-emphasis no-underline hover:underline truncate">{{ r.commit.subject }}</a>
                <span class="shrink-0" :title="fullDate(r.commit.date)">· {{ timeAgo(r.commit.date) }}</span>
              </div>
            </div>
            <template v-if="r.kind === 'branch' && !isDefault(r)">
              <a v-if="r.pull" :href="repoPath(owner, name, 'pull', String(r.pull))" class="flex items-center gap-1 text-label-large text-success no-underline hover:underline" :title="t('Pull request')">
                <span class="i-mdiSourcePull size-4.5" />#{{ r.pull }}
              </a>
              <a
                v-else-if="user && r.ahead" :href="comparePath(owner, name, repo.defaultBranch!, r.name)" class="round-button" :aria-label="t('Open a pull request from {name}', { name: r.name })"
                :title="t('Open a pull request')"
              ><span class="i-mdiSourcePull size-4.5" /></a>
            </template>
            <button type="button" class="round-button" aria-haspopup="menu" :aria-label="t('More for {name}', { name: r.name })" @click="openMenu($event, r)">
              <span class="i-mdiDotsVertical size-4.5" />
            </button>
          </div>
        </div>
        <v-empty-state
          v-else :icon="kind === 'tag' ? mdiTagOutline : mdiSourceBranch"
          :headline="search ? (kind === 'tag' ? t('No tags match “{search}”', { search }) : t('No branches match “{search}”', { search })) : kind === 'tag' ? t('No tags yet') : t('No branches yet')"
          :text="kind === 'tag' && !search ? t('Push one with git push --tags.') : undefined"
        />
      </v-card>
      <v-btn v-if="shown.length > most" variant="text" class="self-center" :text="t('Show older')" @click="most += 200" />
    </div>
    <v-menu v-model="menuOpen" :target="menu?.at" location="bottom end">
      <v-list v-if="menu" density="compact" slim>
        <v-list-item
          v-if="menu.ref.kind === 'branch' && canWrite && (!isDefault(menu.ref) || repo.access === 'admin')" :prepend-icon="mdiPencilOutline" :title="t('Rename')"
          @click="renaming = { name: menu.ref.name, to: menu.ref.name, busy: false }"
        />
        <v-list-item :href="archive(menu.ref.name, 'zip')" :prepend-icon="mdiDownload" :title="t('Download ZIP')" />
        <v-list-item :href="archive(menu.ref.name, 'tar.gz')" :prepend-icon="mdiDownload" :title="t('Download tar.gz')" />
        <v-list-item v-if="menu.ref.kind === 'branch' && canWrite && !isDefault(menu.ref)" :prepend-icon="mdiDeleteOutline" base-color="error" :title="t('Delete')" @click="remove(menu.ref.name)" />
      </v-list>
    </v-menu>
    <v-dialog v-model="renameOpen" max-width="480">
      <v-card v-if="renaming" :title="t('Rename {name}', { name: renaming.name })">
        <v-form @submit.prevent="rename">
          <v-card-text class="flex flex-col gap-4">
            <v-text-field v-model="renaming.to" :label="t('New name')" autofocus hide-details spellcheck="false" autocapitalize="off" class="font-code" />
            <div class="text-body-small text-medium-emphasis">
              {{ t('Its open pull requests and its own protection rule follow. Whoever has it cloned sets the new name on their side:') }}
              <pre class="font-code whitespace-pre-wrap break-all mt-2">{{ renameCommands }}</pre>
            </div>
          </v-card-text>
          <v-card-actions>
            <v-spacer />
            <v-btn variant="text" :text="t('Cancel')" @click="renaming = undefined" />
            <v-btn type="submit" color="primary" variant="flat" :loading="renaming.busy" :disabled="!renaming.to.trim() || renaming.to === renaming.name" :text="t('Rename')" />
          </v-card-actions>
        </v-form>
      </v-card>
    </v-dialog>
  </div>
</template>
