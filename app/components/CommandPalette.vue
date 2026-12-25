<script setup lang="ts">
import type { Repo, RepoSummary } from '#shared/types/git'
import type { Section } from '~/utils/sections'
import { mdiAccountGroupOutline, mdiAccountOutline, mdiAlertCircleOutline, mdiBellOutline, mdiBookOpenPageVariantOutline, mdiChartBar, mdiCodeBraces, mdiCodeTags, mdiCogOutline, mdiCompassOutline, mdiDownloadOutline, mdiEyeOutline, mdiFileOutline, mdiFileSearchOutline, mdiFlagOutline, mdiHistory, mdiHomeOutline, mdiLockOutline, mdiPackageVariantClosed, mdiPlayCircleOutline, mdiPlus, mdiSourceBranch, mdiSourcePull, mdiSourceRepository, mdiTimerOutline, mdiTransferRight, mdiViewColumnOutline } from '@mdi/js'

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

// What's typed, looked up on the server too: repositories past the newest ones, people, and this repository's issues by
// title or number.
interface Found { repos: RepoSummary[], people: { name: string, fullName: string }[], issues: { number: number, title: string, pull: number }[] }
const found = shallowRef<Found>({ repos: [], people: [], issues: [] })
watchDebounced(search, async text => {
  const q = text.trim()
  if (q.length < 2 && !/^#?\d/.test(q))
    return found.value = { repos: [], people: [], issues: [] }
  const [repos, people, issues] = await Promise.all([
    $fetch<RepoSummary[]>('/api/repos', { query: { q } }).catch(() => []),
    user.value ? $fetch<Found['people']>('/api/users', { query: { q } }).catch(() => []) : [],
    name.value ? $fetch<Found['issues']>(`/api/repos/${owner.value}/${name.value}/issues/suggest`, { query: { q: q.replace(/^#/, '') } }).catch(() => []) : [],
  ])
  // An answer that came after more was typed.
  if (search.value.trim() === q)
    found.value = { repos, people, issues }
}, { debounce: 200 })

const terms = computed(() => search.value.toLowerCase().split(/\s+/).filter(Boolean))
function matches(...texts: (string | undefined)[]) {
  const text = texts.join(' ').toLowerCase()
  return terms.value.every(t => text.includes(t))
}

interface Item { title: string, subtitle?: string, prependIcon?: string, to?: string | { path: string, query: Record<string, string> } }
// A settings page's parts, once something is typed: they would bury the rest.
function parts(sections: Section[], path: string): Item[] {
  return terms.value.length ? sections.map(s => ({ title: s.title, subtitle: s.about, prependIcon: s.icon, to: { path, query: { tab: s.value } } })) : []
}
// The palette follows `to` only on a mouse click; Enter runs onClick.
function group(title: string, items: Item[], max = 8) {
  const shown = items.filter(i => matches(i.title, i.subtitle)).slice(0, max).map(({ to, ...i }) => ({ ...i, onClick: () => navigateTo(to) }))
  return shown.length ? [{ type: 'subheader' as const, title }, ...shown] : []
}

const items = computed(() => {
  const typed = search.value.trim()
  const h = here.value?.key === `${owner.value}/${name.value}` ? here.value : undefined
  const at = (...parts: string[]) => repoPath(owner.value, name.value, ...parts)
  const repoItems: Item[] = h
    ? ([
        ...(typed.length >= 2 ? [{ title: t('Search the code for “{text}”', { text: typed }), prependIcon: mdiFileSearchOutline, to: { path: at('search'), query: { q: typed } } }] : []),
        { title: t('Code'), prependIcon: mdiCodeTags, to: at() },
        { title: t('Issues'), prependIcon: mdiAlertCircleOutline, to: at('issues') },
        { title: t('New issue'), prependIcon: mdiPlus, to: at('issues', 'new') },
        { title: t('Pull requests'), prependIcon: mdiSourcePull, to: at('pulls') },
        { title: t('Board'), prependIcon: mdiViewColumnOutline, to: at('board') },
        { title: t('Commits'), prependIcon: mdiHistory, to: at('commits') },
        { title: t('Actions'), prependIcon: mdiPlayCircleOutline, to: at('actions') },
        { title: t('Wiki'), prependIcon: mdiBookOpenPageVariantOutline, to: at('wiki') },
        { title: t('Branches'), prependIcon: mdiSourceBranch, to: at('branches') },
        { title: t('Insights'), prependIcon: mdiChartBar, to: at('insights') },
        { title: t('Releases'), prependIcon: mdiPackageVariantClosed, to: at('releases') },
        { title: t('Milestones'), prependIcon: mdiFlagOutline, to: at('milestones') },
        ...(h.repo.access !== 'read' ? [{ title: t('Time'), prependIcon: mdiTimerOutline, to: at('time') }] : []),
        ...(h.repo.access === 'admin' || h.repo.access === 'maintain' ? [{ title: t('Settings'), prependIcon: mdiCogOutline, to: at('settings') }] : []),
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
    // Matched on the server, which also looks at numbers.
    ...(h && terms.value.length && found.value.issues.length
      ? [{ type: 'subheader' as const, title: t('Issues and pull requests') }, ...found.value.issues.slice(0, 6).map(i => ({ title: `#${i.number} ${i.title}`, prependIcon: i.pull ? mdiSourcePull : mdiAlertCircleOutline, onClick: () => navigateTo(at(i.pull ? 'pull' : 'issues', String(i.number))) }))]
      : []),
    ...group(t('Files'), files, 30),
    ...group(t('Branches'), terms.value.length ? (h?.repo.branches ?? []).map(b => ({ title: b, prependIcon: mdiSourceBranch, to: at('tree', b) })) : [], 5),
    ...group(t('Repositories'), [...new Map([...repos.value ?? [], ...found.value.repos].map(r => [`${r.owner}/${r.name}`, r])).values()].map(r => ({
      title: `${r.owner}/${r.name}`,
      subtitle: r.description || undefined,
      prependIcon: r.private ? mdiLockOutline : mdiSourceRepository,
      to: repoPath(r.owner, r.name),
    }))),
    ...group(t('People'), found.value.people.map(p => ({ title: p.name, subtitle: p.fullName || undefined, prependIcon: mdiAccountOutline, to: `/${p.name}` })), 5),
    ...group(t('Organizations'), (orgs.value ?? []).flatMap(o => [
      { title: o.name, prependIcon: mdiAccountGroupOutline, to: `/${o.name}` },
      { title: t('{name} board', { name: o.name }), subtitle: t('Its repositories\' boards together'), prependIcon: mdiViewColumnOutline, to: `/${o.name}?tab=board` },
    ]), 4),
    ...group(t('Go to'), [
      { title: t('Home'), prependIcon: mdiHomeOutline, to: '/' },
      { title: t('Explore'), prependIcon: mdiCompassOutline, to: '/explore' },
      ...(user.value && typed.length >= 2 ? [{ title: t('Search all code for “{text}”', { text: typed }), prependIcon: mdiFileSearchOutline, to: { path: '/explore', query: { tab: 'code', q: typed } } }] : []),
      ...(user.value
        ? [
            { title: t('Notifications'), prependIcon: mdiBellOutline, to: '/notifications' },
            { title: t('Your issues'), prependIcon: mdiAlertCircleOutline, to: '/issues' },
            { title: t('Your pull requests'), prependIcon: mdiSourcePull, to: '/issues?type=pulls' },
            { title: t('Pull requests waiting for your review'), prependIcon: mdiEyeOutline, to: '/issues?filter=review' },
            { title: t('Time tracking'), prependIcon: mdiTimerOutline, to: '/time' },
            { title: t('New repository'), prependIcon: mdiPlus, to: '/new' },
            { title: t('Import repository'), prependIcon: mdiDownloadOutline, to: '/new?import' },
            { title: t('Migrate from GitHub, GitLab, Gitea or Kova'), prependIcon: mdiTransferRight, to: '/new/migrate' },
            { title: t('New organization'), prependIcon: mdiAccountGroupOutline, to: '/orgs/new' },
            { title: t('New snippet'), prependIcon: mdiCodeBraces, to: '/snippets/new' },
            { title: t('Your snippets'), prependIcon: mdiCodeBraces, to: '/snippets' },
            { title: t('Settings'), prependIcon: mdiCogOutline, to: '/settings' },
          ]
        : []),
    ]),
    ...(h ? group(t('Settings of {repo}', { repo: h.key }), parts(repoSections(h.repo), at('settings'))) : []),
    ...(user.value ? group(t('Your settings'), parts(accountSections(), '/settings')) : []),
    ...(user.value?.isAdmin ? group(t('Site administration'), parts(adminSections(), '/admin')) : []),
  ]
})
</script>

<template>
  <v-command-palette
    v-model="open" v-model:search="search" :items="items" no-filter max-width="640"
    :placeholder="t('Go to a file, repository, person or setting')" :no-data-text="t('Nothing matches')"
  />
</template>
