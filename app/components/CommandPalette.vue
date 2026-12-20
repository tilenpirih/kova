<script setup lang="ts">
import type { Repo, RepoSummary } from '#shared/types/git'
import { mdiAccountGroupOutline, mdiAlertCircleOutline, mdiBellOutline, mdiCodeBraces, mdiCodeTags, mdiCogOutline, mdiCompassOutline, mdiDownloadOutline, mdiFileOutline, mdiFileSearchOutline, mdiFlagOutline, mdiHistory, mdiHomeOutline, mdiLockOutline, mdiMagnify, mdiPackageVariantClosed, mdiPlus, mdiSourceBranch, mdiSourcePull, mdiSourceRepository, mdiTimerOutline, mdiTransferRight, mdiViewColumnOutline } from '@mdi/js'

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
function group(title: string, items: Item[], max = 8) {
  const shown = items.filter(i => matches(i.title, i.subtitle)).slice(0, max)
  return shown.length ? [{ type: 'subheader' as const, title }, ...shown] : []
}

const items = computed(() => {
  const h = here.value?.key === `${owner.value}/${name.value}` ? here.value : undefined
  const at = (...parts: string[]) => repoPath(owner.value, name.value, ...parts)
  const repoItems: Item[] = h
    ? ([
        ...(search.value.trim().length >= 2 ? [{ title: t('Search the code for “{text}”', { text: search.value.trim() }), prependIcon: mdiFileSearchOutline, to: { path: at('search'), query: { q: search.value.trim() } } }] : []),
        { title: t('Code'), prependIcon: mdiCodeTags, to: at() },
        { title: t('Issues'), prependIcon: mdiAlertCircleOutline, to: at('issues') },
        { title: t('New issue'), prependIcon: mdiPlus, to: at('issues', 'new') },
        { title: t('Pull requests'), prependIcon: mdiSourcePull, to: at('pulls') },
        { title: t('Board'), prependIcon: mdiViewColumnOutline, to: at('board') },
        { title: t('Commits'), prependIcon: mdiHistory, to: at('commits') },
        { title: t('Releases'), prependIcon: mdiPackageVariantClosed, to: at('releases') },
        { title: t('Milestones'), prependIcon: mdiFlagOutline, to: at('milestones') },
        { title: t('Time'), prependIcon: mdiTimerOutline, to: at('time') },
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
    ...group(t('Files'), files, 30),
    ...group(t('Branches'), terms.value.length ? (h?.repo.branches ?? []).map(b => ({ title: b, prependIcon: mdiSourceBranch, to: at('tree', b) })) : [], 5),
    ...group(t('Repositories'), (repos.value ?? []).map(r => ({
      title: `${r.owner}/${r.name}`,
      subtitle: r.description || undefined,
      prependIcon: r.private ? mdiLockOutline : mdiSourceRepository,
      to: repoPath(r.owner, r.name),
    }))),
    ...group(t('Organizations'), (orgs.value ?? []).flatMap(o => [
      { title: o.name, prependIcon: mdiAccountGroupOutline, to: `/${o.name}` },
      { title: t('{name} board', { name: o.name }), subtitle: t('Its repositories\' boards together'), prependIcon: mdiViewColumnOutline, to: `/${o.name}?tab=board` },
    ]), 4),
    ...group(t('Go to'), [
      { title: t('Home'), prependIcon: mdiHomeOutline, to: '/' },
      { title: t('Explore'), prependIcon: mdiCompassOutline, to: '/explore' },
      ...(user.value
        ? [
            { title: t('Notifications'), prependIcon: mdiBellOutline, to: '/notifications' },
            { title: t('Your issues'), prependIcon: mdiAlertCircleOutline, to: '/issues' },
            { title: t('Time tracking'), prependIcon: mdiTimerOutline, to: '/time' },
            { title: t('New repository'), prependIcon: mdiPlus, to: '/new' },
            { title: t('Import repository'), prependIcon: mdiDownloadOutline, to: '/new?import' },
            { title: t('Migrate from GitHub, GitLab or Gitea'), prependIcon: mdiTransferRight, to: '/new/migrate' },
            { title: t('New organization'), prependIcon: mdiAccountGroupOutline, to: '/orgs/new' },
            { title: t('New snippet'), prependIcon: mdiCodeBraces, to: '/snippets/new' },
            { title: t('Your snippets'), prependIcon: mdiCodeBraces, to: '/snippets' },
            { title: t('Settings'), prependIcon: mdiCogOutline, to: '/settings' },
          ]
        : []),
    ]),
  ]
})

// The list under the search field: arrows move the highlight (from the first match once something is typed), Enter or
// a click goes there and closes the palette.
const choices = computed(() => items.value.filter((i): i is Item => !('type' in i)))
const highlighted = ref(-1)
watch(search, () => highlighted.value = search.value.trim() ? 0 : -1)
watch(open, now => {
  if (!now)
    search.value = ''
})
function go(item?: Item) {
  if (!item)
    return
  open.value = false
  navigateTo(item.to)
}
function onKeydown(e: KeyboardEvent) {
  const n = choices.value.length
  if (!n || !['ArrowDown', 'ArrowUp', 'Enter'].includes(e.key))
    return
  e.preventDefault()
  if (e.key === 'Enter')
    return go(choices.value[Math.max(highlighted.value, 0)])
  highlighted.value = (highlighted.value + (e.key === 'ArrowDown' ? 1 : n - 1) + (highlighted.value < 0 && e.key === 'ArrowUp' ? 1 : 0)) % n
  nextTick(() => document.getElementById(`palette-${highlighted.value}`)?.scrollIntoView({ block: 'nearest' }))
}
</script>

<template>
  <app-dialog v-model="open" max-width="640" class="command-palette">
    <app-card>
      <app-text-field
        v-model="search" :placeholder="t('Go to a file, repository or page')" :prepend-inner-icon="mdiMagnify" variant="plain"
        hide-details autofocus role="combobox" :aria-controls="choices.length ? 'palette-list' : undefined" :aria-expanded="!!choices.length" :aria-label="t('Go to a file, repository or page')"
        :aria-activedescendant="highlighted >= 0 ? `palette-${highlighted}` : undefined" class="command-palette__search" @keydown="onKeydown"
      />
      <app-list v-if="choices.length" id="palette-list" class="command-palette__list" role="listbox">
        <template v-for="item in items" :key="'type' in item ? `h-${item.title}` : `${item.title}${item.subtitle}`">
          <div v-if="'type' in item" class="list-subheader">
            {{ item.title }}
          </div>
          <app-list-item
            v-else :id="`palette-${choices.indexOf(item)}`" role="option" :aria-selected="choices.indexOf(item) === highlighted"
            :title="item.title" :subtitle="item.subtitle" :prepend-icon="item.prependIcon"
            :class="{ 'list-item--highlighted': choices.indexOf(item) === highlighted }" @click="go(item)"
          />
        </template>
      </app-list>
      <div v-else class="command-palette__no-data">
        {{ t('No file, repository or page matches') }}
      </div>
    </app-card>
  </app-dialog>
</template>

<style>
@layer components {
  .dialog.command-palette {
    margin-top: 15vh;
    max-height: calc(85vh - 48px);
  }
  /* Vuetify's palette: a solo field, 56px tall, the icon centred. */
  .dialog.command-palette .field {
    padding-inline-start: 12px;
  }
  .dialog.command-palette .field__prepend-inner {
    align-items: center;
    padding-block: 0;
  }
  .command-palette__search .field__input {
    min-height: 56px;
    padding: 16px 16px 16px 6px;
  }
  .command-palette__no-data {
    padding: 16px;
    text-align: center;
    opacity: 0.6;
  }
  .command-palette__list .list-subheader {
    opacity: 0.7;
    user-select: none;
  }
  .command-palette__list {
    overflow-y: auto;
  }
  .command-palette .list-item--highlighted::before {
    opacity: calc(var(--v-focus-opacity) * var(--v-theme-overlay-multiplier));
  }
}
</style>
