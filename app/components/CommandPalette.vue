<script setup lang="ts">
import type { Repo, RepoSummary } from '#shared/types/git'
import { mdiAccountGroupOutline, mdiAlertCircleOutline, mdiBellOutline, mdiCodeBraces, mdiCodeTags, mdiCogOutline, mdiCompassOutline, mdiDownloadOutline, mdiFileOutline, mdiFileSearchOutline, mdiFlagOutline, mdiHistory, mdiHomeOutline, mdiLockOutline, mdiPackageVariantClosed, mdiPlus, mdiSourceBranch, mdiSourcePull, mdiSourceRepository, mdiTimerOutline, mdiTransferRight, mdiViewColumnOutline } from '@mdi/js'
import { VCommandPalette } from 'vuetify/labs/VCommandPalette'

// ⌘K / Ctrl+K: go to a page, a repository, and inside one its files, branches and tabs, or search its code.
// Every word typed has to appear (any order, any case); our own filter, so each group can be capped.
const open = defineModel<boolean>({ default: false })
const route = useRoute()
const user = useUser()
const search = ref('')

const owner = computed(() => route.params.repo ? String(route.params.owner) : '')
const name = computed(() => route.params.repo ? String(route.params.repo) : '')
const repos = ref<RepoSummary[]>()
const orgs = ref<{ name: string }[]>()
const here = shallowRef<{ key: string, repo: Repo, files: string[] }>()
watch([open, () => `${owner.value}/${name.value}`], async ([isOpen, key]) => {
  if (!isOpen)
    return
  repos.value ??= await $fetch<RepoSummary[]>('/api/repos').catch(() => [])
  orgs.value ??= user.value ? await $fetch<{ name: string }[]>('/api/me/orgs').catch(() => []) : []
  if (name.value && here.value?.key !== key) {
    const [repo, files] = await Promise.all([$fetch<Repo>(`/api/repos/${key}`), $fetch<string[]>(`/api/repos/${key}/files`, { query: { ref: '' } })])
      .catch(() => [])
    here.value = repo && files ? { key, repo, files } : undefined
  }
}, { immediate: true })

const terms = computed(() => search.value.toLowerCase().split(/\s+/).filter(Boolean))
function matches(...texts: (string | undefined)[]) {
  const text = texts.join(' ').toLowerCase()
  return terms.value.every(t => text.includes(t))
}

interface Item { title: string, subtitle?: string, prependIcon?: string, to?: string | { path: string, query: Record<string, string> } }
// The palette follows `to` only on a mouse click; Enter runs onClick.
function group(title: string, items: Item[], max = 8) {
  const shown = items.filter(i => matches(i.title, i.subtitle)).slice(0, max).map(({ to, ...i }) => ({ ...i, onClick: () => navigateTo(to) }))
  return shown.length ? [{ type: 'subheader' as const, title }, ...shown] : []
}

const items = computed(() => {
  const h = here.value?.key === `${owner.value}/${name.value}` ? here.value : undefined
  const at = (...parts: string[]) => repoPath(owner.value, name.value, ...parts)
  const repoItems: Item[] = h
    ? ([
        ...(search.value.trim().length >= 2 ? [{ title: `Search the code for "${search.value.trim()}"`, prependIcon: mdiFileSearchOutline, to: { path: at('search'), query: { q: search.value.trim() } } }] : []),
        { title: 'Code', prependIcon: mdiCodeTags, to: at() },
        { title: 'Issues', prependIcon: mdiAlertCircleOutline, to: at('issues') },
        { title: 'New issue', prependIcon: mdiPlus, to: at('issues', 'new') },
        { title: 'Pull requests', prependIcon: mdiSourcePull, to: at('pulls') },
        { title: 'Board', prependIcon: mdiViewColumnOutline, to: at('board') },
        { title: 'Commits', prependIcon: mdiHistory, to: at('commits') },
        { title: 'Releases', prependIcon: mdiPackageVariantClosed, to: at('releases') },
        { title: 'Milestones', prependIcon: mdiFlagOutline, to: at('milestones') },
        { title: 'Time', prependIcon: mdiTimerOutline, to: at('time') },
        ...(h.repo.access === 'admin' || h.repo.access === 'maintain' ? [{ title: 'Settings', prependIcon: mdiCogOutline, to: at('settings') }] : []),
      ] as Item[]).map(i => ({ ...i, subtitle: h.key }))
    : []
  // A file's name matching beats only its folder matching; then shorter paths first.
  const files = h && terms.value.length
    ? h.files.filter(f => matches(f))
        .sort((a, b) => Number(matches(b.split('/').at(-1))) - Number(matches(a.split('/').at(-1))) || a.length - b.length)
        .map(f => ({ title: f, prependIcon: mdiFileOutline, to: at('blob', h.repo.defaultBranch!, f) }))
    : []
  return [
    ...group(h ? h.key : '', repoItems, terms.value.length ? 4 : 8),
    ...group('Files', files, 30),
    ...group('Branches', terms.value.length ? (h?.repo.branches ?? []).map(b => ({ title: b, prependIcon: mdiSourceBranch, to: at('tree', b) })) : [], 5),
    ...group('Repositories', (repos.value ?? []).map(r => ({
      title: `${r.owner}/${r.name}`,
      subtitle: r.description || undefined,
      prependIcon: r.private ? mdiLockOutline : mdiSourceRepository,
      to: repoPath(r.owner, r.name),
    }))),
    ...group('Organizations', (orgs.value ?? []).flatMap(o => [
      { title: o.name, prependIcon: mdiAccountGroupOutline, to: `/${o.name}` },
      { title: `${o.name} board`, subtitle: 'Its repositories\' boards together', prependIcon: mdiViewColumnOutline, to: `/${o.name}?tab=board` },
    ]), 4),
    ...group('Go to', [
      { title: 'Home', prependIcon: mdiHomeOutline, to: '/' },
      { title: 'Explore', prependIcon: mdiCompassOutline, to: '/explore' },
      ...(user.value
        ? [
            { title: 'Notifications', prependIcon: mdiBellOutline, to: '/notifications' },
            { title: 'Your issues', prependIcon: mdiAlertCircleOutline, to: '/issues' },
            { title: 'Time tracking', prependIcon: mdiTimerOutline, to: '/time' },
            { title: 'New repository', prependIcon: mdiPlus, to: '/new' },
            { title: 'Import repository', prependIcon: mdiDownloadOutline, to: '/new?import' },
            { title: 'Migrate from GitHub, GitLab or Gitea', prependIcon: mdiTransferRight, to: '/new/migrate' },
            { title: 'New organization', prependIcon: mdiAccountGroupOutline, to: '/orgs/new' },
            { title: 'New snippet', prependIcon: mdiCodeBraces, to: '/snippets/new' },
            { title: 'Your snippets', prependIcon: mdiCodeBraces, to: '/snippets' },
            { title: 'Settings', prependIcon: mdiCogOutline, to: '/settings' },
          ]
        : []),
    ]),
  ]
})
</script>

<template>
  <v-command-palette
    v-model="open" v-model:search="search" :items="items" no-filter max-width="640"
    placeholder="Go to a file, repository or page" no-data-text="No file, repository or page matches"
  />
</template>
