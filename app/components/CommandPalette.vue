<script setup lang="ts">
import type { Repo, RepoSummary } from '#shared/types/git'
import { mdiAccountGroupOutline, mdiAlertCircleOutline, mdiBellOutline, mdiCodeBraces, mdiCodeTags, mdiCogOutline, mdiCompassOutline, mdiDownloadOutline, mdiFileOutline, mdiFileSearchOutline, mdiFlagOutline, mdiHistory, mdiHomeOutline, mdiLockOutline, mdiPackageVariantClosed, mdiPlus, mdiSourceBranch, mdiSourcePull, mdiSourceRepository, mdiTimerOutline, mdiTransferRight, mdiViewColumnOutline } from '@mdi/js'

const { t } = useI18n({ useScope: 'local' })
const { t: tg } = useI18n({ useScope: 'global' })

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
        ...(search.value.trim().length >= 2 ? [{ title: t('Search the code for “{text}”', { text: search.value.trim() }), prependIcon: mdiFileSearchOutline, to: { path: at('search'), query: { q: search.value.trim() } } }] : []),
        { title: tg('Code'), prependIcon: mdiCodeTags, to: at() },
        { title: tg('Issues'), prependIcon: mdiAlertCircleOutline, to: at('issues') },
        { title: t('New issue'), prependIcon: mdiPlus, to: at('issues', 'new') },
        { title: tg('Pull requests'), prependIcon: mdiSourcePull, to: at('pulls') },
        { title: tg('Board'), prependIcon: mdiViewColumnOutline, to: at('board') },
        { title: tg('Commits'), prependIcon: mdiHistory, to: at('commits') },
        { title: tg('Releases'), prependIcon: mdiPackageVariantClosed, to: at('releases') },
        { title: t('Milestones'), prependIcon: mdiFlagOutline, to: at('milestones') },
        { title: tg('Time'), prependIcon: mdiTimerOutline, to: at('time') },
        ...(h.repo.access === 'admin' || h.repo.access === 'maintain' ? [{ title: tg('Settings'), prependIcon: mdiCogOutline, to: at('settings') }] : []),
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
    ...group(tg('Files'), files, 30),
    ...group(t('Branches'), terms.value.length ? (h?.repo.branches ?? []).map(b => ({ title: b, prependIcon: mdiSourceBranch, to: at('tree', b) })) : [], 5),
    ...group(tg('Repositories'), (repos.value ?? []).map(r => ({
      title: `${r.owner}/${r.name}`,
      subtitle: r.description || undefined,
      prependIcon: r.private ? mdiLockOutline : mdiSourceRepository,
      to: repoPath(r.owner, r.name),
    }))),
    ...group(tg('Organizations'), (orgs.value ?? []).flatMap(o => [
      { title: o.name, prependIcon: mdiAccountGroupOutline, to: `/${o.name}` },
      { title: t('{name} board', { name: o.name }), subtitle: t('Its repositories\' boards together'), prependIcon: mdiViewColumnOutline, to: `/${o.name}?tab=board` },
    ]), 4),
    ...group(t('Go to'), [
      { title: tg('Home'), prependIcon: mdiHomeOutline, to: '/' },
      { title: tg('Explore'), prependIcon: mdiCompassOutline, to: '/explore' },
      ...(user.value
        ? [
            { title: tg('Notifications'), prependIcon: mdiBellOutline, to: '/notifications' },
            { title: tg('Your issues'), prependIcon: mdiAlertCircleOutline, to: '/issues' },
            { title: tg('Time tracking'), prependIcon: mdiTimerOutline, to: '/time' },
            { title: tg('New repository'), prependIcon: mdiPlus, to: '/new' },
            { title: tg('Import repository'), prependIcon: mdiDownloadOutline, to: '/new?import' },
            { title: t('Migrate from GitHub, GitLab or Gitea'), prependIcon: mdiTransferRight, to: '/new/migrate' },
            { title: tg('New organization'), prependIcon: mdiAccountGroupOutline, to: '/orgs/new' },
            { title: tg('New snippet'), prependIcon: mdiCodeBraces, to: '/snippets/new' },
            { title: t('Your snippets'), prependIcon: mdiCodeBraces, to: '/snippets' },
            { title: tg('Settings'), prependIcon: mdiCogOutline, to: '/settings' },
          ]
        : []),
    ]),
  ]
})
</script>

<template>
  <v-command-palette
    v-model="open" v-model:search="search" :items="items" no-filter max-width="640"
    :placeholder="t('Go to a file, repository or page')" :no-data-text="t('No file, repository or page matches')"
  />
</template>

<i18n lang="json">
{
  "en": {
    "Branches": "Branches",
    "Go to": "Go to",
    "Go to a file, repository or page": "Go to a file, repository or page",
    "Its repositories' boards together": "Its repositories' boards together",
    "Migrate from GitHub, GitLab or Gitea": "Migrate from GitHub, GitLab or Gitea",
    "Milestones": "Milestones",
    "New issue": "New issue",
    "No file, repository or page matches": "No file, repository or page matches",
    "Search the code for “{text}”": "Search the code for “{text}”",
    "Your snippets": "Your snippets",
    "{name} board": "{name} board"
  },
  "sl": {
    "Branches": "Veje",
    "Go to": "Pojdi na",
    "Go to a file, repository or page": "Pojdi na datoteko, repozitorij ali stran",
    "Its repositories' boards together": "Table njenih repozitorijev skupaj",
    "Migrate from GitHub, GitLab or Gitea": "Selitev z GitHuba, GitLaba ali Gitee",
    "Milestones": "Mejniki",
    "New issue": "Nova zadeva",
    "No file, repository or page matches": "Nobena datoteka, repozitorij ali stran se ne ujema",
    "Search the code for “{text}”": "Išči »{text}« po kodi",
    "Your snippets": "Vaši izrezki",
    "{name} board": "Tabla {name}"
  }
}
</i18n>
