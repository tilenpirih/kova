<script setup lang="ts">
import { mdiCheckCircle, mdiCircleHalfFull, mdiClockOutline, mdiMinus } from '@mdi/js'
import results from '~~/scripts/bench/results.json'

const { t: tg } = useI18n({ useScope: 'global' })
const { t, locale } = useI18n({ useScope: 'local' })

// Not linked from anywhere yet: how Kova stands next to the others, for a landing page later. The numbers are
// scripts/bench/bench.mjs's, measured on one machine (results.json, read at build time); the features were checked
// against each one's docs, release notes and UI strings at the version measured (December 2026).
useHead({ title: t('Compared with other forges'), meta: [{ name: 'robots', content: 'noindex' }] })

interface Page { html: { ms: number, kb: number }, browser?: { coldMs: number, warmMs: number, kb: number, jsKb: number, requests: number } }
interface Load { rps: number, p50: number, p99: number, errors: number, crashed?: string }
interface Result {
  name: string
  version: string
  image: string
  imageMB: number
  firstStartS: number
  restartS: number
  idleEmpty: { memMB: number, cpuPct: number }
  idleAfter: { memMB: number, cpuPct: number }
  pushS: number
  pushPeakMB: number
  browsePeakMB: number
  loadPeakMB: number
  clonePeakMB: number
  diskMB: number
  processes: number
  clone: { fullS: number, shallowS: number }
  pages: Record<string, Page>
  load: Record<string, Load>
  date: string
}
const R = results as unknown as { machine: Record<string, string | number>, repo: { name: string, commit: string, commits: number, files: number, refs: number }, forges: Record<string, Result> }

// The measured ones, Kova first; GitLab twice, as installed and tuned down as its docs suggest for small machines.
const MEASURED = (['kova', 'gitea', 'forgejo', 'gitlab', 'gitlab-lite'] as const).filter(k => R.forges[k]).map(key => ({ key, ...R.forges[key]! }))
type Measured = typeof MEASURED[number]

const size = (mb: number) => mb >= 1000 ? `${(mb / 1024).toFixed(1)} GB` : `${Math.round(mb)} MB`
const secs = (s: number) => s >= 100 ? `${Math.floor(s / 60)} min ${Math.round(s % 60)} s` : s >= 10 ? `${Math.round(s)} s` : `${s.toFixed(1)} s`
const ms = (x: number) => x >= 1000 ? `${(x / 1000).toFixed(1)} s` : `${Math.round(x)} ms`
const kb = (x: number) => x >= 1000 ? `${(x / 1024).toFixed(1)} MB` : `${Math.round(x)} KB`
const PAGES = { home: t('Repository home'), tree: t('A folder'), file: t('A 7,000-line file'), commits: tg('History'), commit: t('A commit'), blame: t('Blame') } as const
const pageKeys = Object.keys(PAGES) as (keyof typeof PAGES)[]
/** The six pages' first visits added up: one number for "how long the pages take", each page weighing its own. */
const browsing = (f: Measured) => pageKeys.reduce((sum, p) => sum + (f.pages[p]?.browser?.coldMs ?? 0), 0)
const traffic = (f: Measured) => pageKeys.reduce((sum, p) => sum + (f.pages[p]?.browser?.kb ?? 0), 0)

// Lower is better everywhere here; Kova's bar in the accent, the others grey (one series, emphasis on ours).
const CHARTS = [
  { title: t('Memory when idle'), note: t('After the push, the pages, the load and the clones, left alone for a minute'), value: (f: Measured) => f.idleAfter.memMB, fmt: size },
  { title: t('Docker image'), note: t('What docker pull downloads, unpacked'), value: (f: Measured) => f.imageMB, fmt: size },
  { title: t('Pushing git/git'), note: t('{commits} commits and {refs} branches and tags into an empty repo', { commits: R.repo.commits.toLocaleString(locale.value), refs: R.repo.refs.toLocaleString(locale.value) }), value: (f: Measured) => f.pushS, fmt: secs },
  { title: t('Six pages, first visit'), note: t('From navigating until the content shows, empty cache, added up'), value: browsing, fmt: ms },
]
function bars(chart: typeof CHARTS[number]) {
  const max = Math.max(...MEASURED.map(chart.value))
  return MEASURED.map(f => ({ key: f.key, name: f.name, value: chart.value(f), pct: Math.max(0.5, chart.value(f) / max * 100) })).toSorted((a, b) => a.value - b.value)
}

const TABLE: { group: string, rows: { label: string, cell: (f: Measured) => string }[] }[] = [
  {
    group: t('Footprint'),
    rows: [
      { label: t('Docker image'), cell: f => size(f.imageMB) },
      { label: t('Processes running'), cell: f => String(f.processes) },
      { label: t('Memory, idle and empty'), cell: f => size(f.idleEmpty.memMB) },
      { label: t('Memory, idle after use'), cell: f => size(f.idleAfter.memMB) },
      { label: t('Memory, at most under load'), cell: f => size(f.loadPeakMB) },
      { label: t('CPU when idle (one core)'), cell: f => `${f.idleAfter.cpuPct.toFixed(1)} %` },
      { label: t('Disk with git/git'), cell: f => size(f.diskMB) },
      { label: t('First start'), cell: f => secs(f.firstStartS) },
      { label: t('Restart'), cell: f => secs(f.restartS) },
    ],
  },
  {
    group: 'Git',
    rows: [
      { label: t('Push git/git (HTTP)'), cell: f => secs(f.pushS) },
      { label: t('Clone git/git'), cell: f => secs(f.clone.fullS) },
      { label: t('Clone, depth 1 (as CI does)'), cell: f => secs(f.clone.shallowS) },
    ],
  },
  {
    group: t('Under load (16 at once, 15 s)'),
    rows: [
      { label: t('Repository home'), cell: f => loadCell(f.load.home) },
      { label: t('Raw file'), cell: f => loadCell(f.load.raw) },
      { label: t('A 7,000-line file'), cell: f => loadCell(f.load.file) },
    ],
  },
]
function loadCell(l?: Load) {
  if (!l)
    return '–'
  if (l.crashed)
    return `crashed (${Math.round(l.rps)}/s before)`
  // GitLab's own rate limit on raw files answers 429 to most of them.
  return `${Math.round(l.rps)}/s, p99 ${ms(l.p99)}${l.errors ? `, ${l.errors.toLocaleString('en')} refused` : ''}`
}

type Mark = 'yes' | 'partial' | 'planned' | 'no'
type Cell = Mark | [Mark, string]
interface Row { feature: string, ours: Cell, gitea: Cell, forgejo: Cell, gitlab: Cell, github: Cell }

const FORGES = [
  { key: 'ours', name: 'Kova' },
  { key: 'gitea', name: 'Gitea' },
  { key: 'forgejo', name: 'Forgejo' },
  { key: 'gitlab', name: 'GitLab CE' },
  { key: 'github', name: 'GitHub' },
] as const

const SECTIONS: { title: string, rows: Row[] }[] = [
  {
    title: t('Running it'),
    rows: [
      { feature: t('What runs'), ours: ['yes', t('One Node process and git')], gitea: ['yes', t('One Go binary and git (and OpenSSH in the image)')], forgejo: ['yes', t('One Go binary and git (and OpenSSH in the image)')], gitlab: ['no', t('Puma, Sidekiq, Gitaly, Workhorse, PostgreSQL, Redis, NGINX and more')], github: ['no', t('Hosted; Enterprise Server is a VM')] },
      { feature: t('Database'), ours: ['yes', t('SQLite, built into Node')], gitea: ['yes', t('SQLite, MySQL, PostgreSQL, MSSQL')], forgejo: ['yes', t('SQLite, MySQL, PostgreSQL')], gitlab: ['partial', t('PostgreSQL only')], github: 'no' },
      { feature: t('Plain git repos on disk'), ours: ['yes', t('owner/name.git, clonable without the app')], gitea: 'yes', forgejo: 'yes', gitlab: ['partial', t('Bare repos at hashed paths')], github: 'no' },
      { feature: t('One container, one volume'), ours: 'yes', gitea: 'yes', forgejo: 'yes', gitlab: ['partial', t('One image, three volumes')], github: 'no' },
    ],
  },
  {
    title: tg('Code'),
    rows: [
      { feature: t('File tree beside the code'), ours: ['yes', t('Virtualized, searchable; drag to move files')], gitea: ['partial', t('No search')], forgejo: ['no', t('Beside diffs only')], gitlab: 'yes', github: 'yes' },
      { feature: t('Diffs: split or unified, file tree, highlighting'), ours: 'yes', gitea: 'yes', forgejo: 'yes', gitlab: 'yes', github: 'yes' },
      { feature: t('Blame'), ours: 'yes', gitea: 'yes', forgejo: 'yes', gitlab: 'yes', github: 'yes' },
      { feature: t('Branches and tags; zip/tar.gz download'), ours: 'yes', gitea: 'yes', forgejo: 'yes', gitlab: 'yes', github: 'yes' },
      { feature: t('Code search'), ours: ['yes', t('Per repo (git grep)')], gitea: ['yes', t('Per repo; an indexer for all repos')], forgejo: ['yes', t('Per repo; an indexer for all repos')], gitlab: ['partial', t('Per project; wider needs Elasticsearch or Zoekt')], github: 'yes' },
      { feature: t('Edit, upload, rename and delete files in the browser'), ours: 'yes', gitea: 'yes', forgejo: 'yes', gitlab: 'yes', github: 'yes' },
      { feature: t('Git LFS'), ours: 'yes', gitea: 'yes', forgejo: 'yes', gitlab: 'yes', github: 'yes' },
      { feature: t('Protocol v2, partial clones'), ours: 'yes', gitea: 'yes', forgejo: 'yes', gitlab: 'yes', github: 'yes' },
      { feature: t('SSH without an extra server'), ours: ['yes', t('Built in')], gitea: ['yes', t('Built in, or OpenSSH')], forgejo: ['yes', t('Built in, or OpenSSH')], gitlab: ['partial', t('OpenSSH, or gitlab-sshd')], github: 'yes' },
      { feature: t('Archive, rename and transfer repos'), ours: 'yes', gitea: 'yes', forgejo: 'yes', gitlab: 'yes', github: 'yes' },
      { feature: t('Pull and push mirrors'), ours: 'yes', gitea: 'yes', forgejo: 'yes', gitlab: ['partial', t('Pull mirrors are a paid tier')], github: 'no' },
      { feature: tg('Wiki'), ours: ['yes', t('Folders, uploads, search')], gitea: ['yes', t('No search')], forgejo: 'yes', gitlab: ['yes', t('Group wikis are a paid tier')], github: 'yes' },
      { feature: tg('Snippets'), ours: ['yes', t('Git-backed, clonable')], gitea: 'no', forgejo: 'no', gitlab: 'yes', github: ['yes', t('Gists')] },
    ],
  },
  {
    title: t('Pull requests and review'),
    rows: [
      { feature: t('Forks, pull requests from them'), ours: ['yes', t('Hardlinked; their pull requests run no CI yet')], gitea: 'yes', forgejo: 'yes', gitlab: 'yes', github: 'yes' },
      { feature: t('Merge, squash, rebase'), ours: ['yes', t('Without a worktree')], gitea: 'yes', forgejo: 'yes', gitlab: 'yes', github: 'yes' },
      { feature: t('Approve or ask for changes'), ours: 'yes', gitea: 'yes', forgejo: 'yes', gitlab: ['partial', t('Approvals don\'t block merging on Free')], github: 'yes' },
      { feature: t('Line comments, threads, resolve'), ours: ['yes', t('Several lines at once; on commits too')], gitea: 'yes', forgejo: 'yes', gitlab: 'yes', github: 'yes' },
      { feature: t('Pending reviews, files marked viewed'), ours: 'yes', gitea: 'yes', forgejo: 'yes', gitlab: 'yes', github: 'yes' },
      { feature: t('Suggested changes, applied with a click'), ours: 'yes', gitea: 'no', forgejo: ['planned', t('In v18')], gitlab: 'yes', github: 'yes' },
      { feature: t('Resolve conflicts in the browser'), ours: ['yes', t('Text files')], gitea: 'no', forgejo: 'no', gitlab: 'yes', github: 'yes' },
      { feature: t('Revert a merged pull request'), ours: ['yes', t('In a new pull request')], gitea: ['partial', t('Revert a commit onto a branch')], forgejo: ['partial', t('Revert a commit onto a branch')], gitlab: 'yes', github: 'yes' },
      { feature: t('Protected branches: who pushes, who merges, approvals'), ours: 'yes', gitea: 'yes', forgejo: 'yes', gitlab: ['partial', t('Required approvals are a paid tier')], github: ['partial', t('Private repos need a paid plan')] },
      { feature: t('Required status checks'), ours: 'yes', gitea: 'yes', forgejo: 'yes', gitlab: ['partial', t('Pipelines must pass; external checks are Ultimate')], github: 'yes' },
      { feature: t('“Fixes #12” closes the issue on merge'), ours: 'yes', gitea: 'yes', forgejo: 'yes', gitlab: 'yes', github: 'yes' },
    ],
  },
  {
    title: t('Issues and planning'),
    rows: [
      { feature: t('Issues with labels, several assignees'), ours: 'yes', gitea: 'yes', forgejo: 'yes', gitlab: ['partial', t('One assignee on Free')], github: 'yes' },
      { feature: t('Markdown editor: toolbar, preview, pasted pictures'), ours: 'yes', gitea: 'yes', forgejo: 'yes', gitlab: 'yes', github: 'yes' },
      { feature: t('Kanban boards'), ours: ['yes', t('Per repo and across an organization; drag, keyboard, phones')], gitea: ['yes', t('Projects, per repo or organization')], forgejo: ['yes', t('Projects, per repo or organization')], gitlab: ['yes', t('One group board on Free')], github: ['yes', t('Projects')] },
      { feature: t('Milestones with progress'), ours: 'yes', gitea: 'yes', forgejo: 'yes', gitlab: 'yes', github: 'yes' },
      { feature: t('Confidential issues'), ours: 'yes', gitea: 'no', forgejo: 'no', gitlab: 'yes', github: ['partial', t('Security advisories')] },
      { feature: t('Move an issue to another repo'), ours: 'yes', gitea: 'no', forgejo: 'no', gitlab: 'yes', github: 'yes' },
      { feature: t('Create a branch from an issue'), ours: 'yes', gitea: 'no', forgejo: 'no', gitlab: 'yes', github: 'yes' },
      { feature: t('Repeating issues'), ours: ['yes', t('Daily, weekly, monthly')], gitea: 'no', forgejo: 'no', gitlab: 'no', github: 'no' },
      { feature: t('Time tracking with a stopwatch'), ours: 'yes', gitea: 'yes', forgejo: 'yes', gitlab: ['partial', t('/spend and /estimate, no stopwatch')], github: 'no' },
      { feature: t('Time reports: periods, people, CSV, hourly rate'), ours: 'yes', gitea: ['partial', t('Per organization, no CSV')], forgejo: ['partial', t('A sum on the issue list')], gitlab: ['partial', t('Per project')], github: 'no' },
    ],
  },
  {
    title: t('Around it'),
    rows: [
      { feature: t('Releases with files'), ours: 'yes', gitea: 'yes', forgejo: 'yes', gitlab: 'yes', github: 'yes' },
      { feature: t('Webhooks, notifications, email'), ours: ['yes', t('Slack and Discord formats too')], gitea: 'yes', forgejo: 'yes', gitlab: 'yes', github: 'yes' },
      { feature: t('Browser push notifications'), ours: 'yes', gitea: 'no', forgejo: 'no', gitlab: 'no', github: ['no', t('In its phone app')] },
      { feature: 'CI/CD', ours: ['yes', t('Gitea\'s and Forgejo\'s runner, same workflows, artifacts')], gitea: ['yes', t('Gitea Actions')], forgejo: ['yes', t('Forgejo Actions')], gitlab: 'yes', github: 'yes' },
      { feature: t('MCP server for AI assistants'), ours: ['yes', t('Built in')], gitea: ['partial', t('A separate server')], forgejo: ['partial', t('Community servers')], gitlab: ['yes', t('Built in, Free since 19.2')], github: 'yes' },
      { feature: t('Package registry'), ours: ['no', t('Not a goal')], gitea: 'yes', forgejo: 'yes', gitlab: 'yes', github: 'yes' },
      { feature: t('Federation'), ours: 'no', gitea: 'no', forgejo: ['partial', t('Early: following repos')], gitlab: 'no', github: 'no' },
    ],
  },
  {
    title: t('Accounts and admin'),
    rows: [
      { feature: t('Two-factor sign-in (TOTP)'), ours: 'yes', gitea: 'yes', forgejo: 'yes', gitlab: 'yes', github: 'yes' },
      { feature: t('Passkeys and security keys'), ours: 'yes', gitea: 'yes', forgejo: 'yes', gitlab: 'yes', github: 'yes' },
      { feature: t('Sessions you can sign out remotely'), ours: 'yes', gitea: 'no', forgejo: 'no', gitlab: 'yes', github: 'yes' },
      { feature: t('Organizations and teams'), ours: 'yes', gitea: 'yes', forgejo: 'yes', gitlab: 'yes', github: 'yes' },
      { feature: t('Subgroups (nested organizations)'), ours: ['yes', t('Roles and teams reach down')], gitea: 'no', forgejo: 'no', gitlab: 'yes', github: ['partial', t('Nested teams only')] },
      { feature: t('Organization and repo access tokens'), ours: ['yes', t('Bots with a role')], gitea: ['partial', t('Bot accounts, made by site admins')], forgejo: ['no', t('Tokens limited to chosen repos')], gitlab: 'yes', github: ['partial', t('Fine-grained tokens, apps')] },
      { feature: t('Sign in with GitHub, Google, OpenID Connect'), ours: 'yes', gitea: 'yes', forgejo: 'yes', gitlab: 'yes', github: 'no' },
      { feature: 'LDAP', ours: ['yes', t('Accounts made at the first sign-in')], gitea: 'yes', forgejo: 'yes', gitlab: 'yes', github: ['partial', t('Enterprise Server')] },
      { feature: t('Audit log'), ours: ['yes', t('Sign-ins, accounts, repositories, settings')], gitea: ['yes', t('Since 28, off by default')], forgejo: 'no', gitlab: ['partial', t('Sign-ins only on Free')], github: ['partial', t('Organizations; more on Enterprise')] },
      { feature: t('Languages'), ours: ['yes', t('English and Slovenian; each person picks')], gitea: 'yes', forgejo: 'yes', gitlab: 'yes', github: ['no', t('English only')] },
      { feature: t('Branding: logo, theme from one colour, every colour'), ours: 'yes', gitea: ['partial', t('Custom CSS and templates')], forgejo: ['partial', t('Custom CSS and templates')], gitlab: ['partial', t('Logo and messages')], github: 'no' },
    ],
  },
  {
    title: t('How it feels'),
    rows: [
      { feature: t('Material 3 design, light and dark'), ours: 'yes', gitea: ['partial', t('Its own; dark theme')], forgejo: ['partial', t('Its own; dark theme')], gitlab: ['partial', t('Pajamas; dark mode')], github: ['partial', t('Primer; dark mode')] },
      { feature: t('Themes'), ours: ['yes', t('Eleven, each light and dark, per person')], gitea: ['partial', t('Light, dark, colour-blind')], forgejo: ['partial', t('A few built in')], gitlab: ['partial', t('Light, dark, navigation colours')], github: ['partial', t('Light, dark, colour-blind')] },
      { feature: t('Phone layout with bottom navigation, installable'), ours: 'yes', gitea: 'partial', forgejo: 'partial', gitlab: 'partial', github: ['partial', t('And an app')] },
      { feature: t('Command palette (⌘K)'), ours: ['yes', t('Files, branches, repos, pages, code')], gitea: ['partial', t('Go to file, repo switcher')], forgejo: ['partial', t('Go to file')], gitlab: 'yes', github: 'yes' },
    ],
  },
]

const LOOK: Record<Mark, { icon: string, color?: string, label: string }> = {
  yes: { icon: mdiCheckCircle, color: 'success', label: t('Yes') },
  partial: { icon: mdiCircleHalfFull, color: 'warning', label: t('Partly') },
  planned: { icon: mdiClockOutline, color: 'info', label: t('Planned') },
  no: { icon: mdiMinus, label: t('No') },
}
const mark = (cell: Cell) => Array.isArray(cell) ? cell[0] : cell
const note = (cell: Cell) => Array.isArray(cell) ? cell[1] : ''
const allRows = SECTIONS.flatMap(s => s.rows)
const score = (key: typeof FORGES[number]['key']) => allRows.filter(r => mark(r[key]) === 'yes').length
</script>

<template>
  <div class="page-container py-6 flex flex-col gap-8">
    <header class="flex flex-col gap-2">
      <h1 class="text-headline-medium">
        {{ t('Kova next to Gitea, Forgejo and GitLab') }}
      </h1>
      <p class="text-body-large text-medium-emphasis max-w-[52rem]">
        {{ t('Measured on one machine: the same repository, {name} ({commits} commits, {files} files, {refs} branches and tags), pushed into each, then the same pages, clones and load, one forge at a time from an empty volume. Then what each one offers, checked against its docs and UI at the version measured.', { name: R.repo.name, commits: R.repo.commits.toLocaleString(locale), files: R.repo.files.toLocaleString(locale), refs: R.repo.refs.toLocaleString(locale) }) }}
      </p>
    </header>

    <section class="flex flex-col gap-4">
      <h2 class="text-title-large">
        {{ t('Measured') }}
      </h2>
      <div class="grid gap-4 md:grid-cols-2">
        <v-card v-for="c in CHARTS" :key="c.title" variant="outlined" class="border-outline-variant p-4 flex flex-col gap-3">
          <div>
            <h3 class="text-title-medium">
              {{ c.title }}
            </h3>
            <p class="text-body-small text-medium-emphasis">
              {{ t('{note}. Shorter is better.', { note: c.note }) }}
            </p>
          </div>
          <div class="flex flex-col gap-2" role="list">
            <div v-for="b in bars(c)" :key="b.key" class="bar-row" role="listitem" :title="`${b.name}: ${c.fmt(b.value)}`">
              <span class="text-body-medium truncate" :class="{ 'font-600': b.key === 'kova' }">{{ b.name }}</span>
              <div class="h-3">
                <div class="bar" :class="b.key === 'kova' ? 'bg-primary' : 'bg-outline'" :style="{ width: `${b.pct}%` }" />
              </div>
              <span class="text-body-medium text-right tabular-nums" :class="{ 'font-600': b.key === 'kova' }">{{ c.fmt(b.value) }}</span>
            </div>
          </div>
        </v-card>
      </div>

      <v-card variant="outlined" class="border-outline-variant overflow-x-auto">
        <table class="forge-table">
          <thead>
            <tr>
              <th class="sticky left-0 bg-surface z-1 text-left">
                {{ t('Measured') }}
              </th>
              <th v-for="f in MEASURED" :key="f.key" :class="{ 'text-primary': f.key === 'kova' }">
                {{ f.name }}<div class="text-label-small text-medium-emphasis font-400">
                  {{ f.version }}
                </div>
              </th>
            </tr>
          </thead>
          <tbody v-for="g in TABLE" :key="g.group">
            <tr>
              <th :colspan="MEASURED.length + 1" class="section text-left">
                {{ g.group }}
              </th>
            </tr>
            <tr v-for="r in g.rows" :key="r.label">
              <td class="sticky left-0 bg-surface z-1 feature">
                {{ r.label }}
              </td>
              <td v-for="f in MEASURED" :key="f.key" class="text-center tabular-nums" :class="{ ours: f.key === 'kova' }">
                {{ r.cell(f) }}
              </td>
            </tr>
          </tbody>
          <tbody>
            <tr>
              <th :colspan="MEASURED.length + 1" class="section text-left">
                {{ t('Pages: first visit / coming back, and what a first visit downloads') }}
              </th>
            </tr>
            <tr v-for="p in pageKeys" :key="p">
              <td class="sticky left-0 bg-surface z-1 feature">
                {{ PAGES[p] }}
              </td>
              <td v-for="f in MEASURED" :key="f.key" class="text-center tabular-nums" :class="{ ours: f.key === 'kova' }">
                <template v-if="f.pages[p]?.browser">
                  {{ ms(f.pages[p]!.browser!.coldMs) }} / {{ ms(f.pages[p]!.browser!.warmMs) }}
                  <div class="text-label-small text-medium-emphasis">
                    {{ kb(f.pages[p]!.browser!.kb) }}, {{ t('{count} request | {count} requests', f.pages[p]!.browser!.requests) }}
                  </div>
                </template>
              </td>
            </tr>
            <tr>
              <td class="sticky left-0 bg-surface z-1 feature">
                {{ t('All six pages') }}
              </td>
              <td v-for="f in MEASURED" :key="f.key" class="text-center tabular-nums font-500" :class="{ ours: f.key === 'kova' }">
                {{ ms(browsing(f)) }}
                <div class="text-label-small text-medium-emphasis font-400">
                  {{ kb(traffic(f)) }}
                </div>
              </td>
            </tr>
          </tbody>
        </table>
      </v-card>

      <details class="text-body-medium text-medium-emphasis max-w-[52rem]">
        <summary class="cursor-pointer text-on-surface">
          {{ t('How it was measured') }}
        </summary>
        <ul class="list-disc pl-6 mt-2 flex flex-col gap-1">
          <li>
            {{ t('{cpu}, {ram} GB RAM, Docker {docker}, {browser}; {date}.', { cpu: R.machine.cpu, ram: R.machine.ramGB, docker: R.machine.docker, browser: R.machine.browser, date: MEASURED[0]?.date }) }} {{ t('Each forge on 4 of its cores, as on a small server (GitLab starts a worker per core it sees); the browser, the load and the git clients on the others. Nothing else ran meanwhile.') }}
          </li>
          <li>
            {{ t('Each forge\'s official image as its docs install it, nothing tuned: SQLite for Gitea and Forgejo, the Omnibus image for GitLab. "Tuned down" is GitLab with its docs\' memory-constrained settings (one Puma process, ten Sidekiq threads, no Prometheus).') }}
          </li>
          <li>{{ t('Memory is what docker stats shows: the container\'s memory without the page cache the kernel can drop.') }}</li>
          <li>
            {{ t('Pages: from navigating until the page\'s content is visible (a line of the file, the README\'s title, the newest commit), in a fresh browser profile, median of five after one that warms the server. Downloads are those of the first visit until the network is quiet. Straight to the container, no proxy in front.') }}
          </li>
          <li>{{ t('Load: 16 clients asking one after another for 15 seconds; requests a second and the 99th percentile.') }}</li>

          <i18n-t scope="global" keypath="Run it yourself: {script} (its header says how), results in {results}." tag="li">
            <template #script>
              <code>scripts/bench/bench.mjs</code>
            </template>
            <template #results>
              <code>scripts/bench/results.json</code>
            </template>
          </i18n-t>
        </ul>
      </details>
    </section>

    <section class="flex flex-col gap-4">
      <h2 class="text-title-large">
        {{ t('What each one offers') }}
      </h2>
      <div class="grid gap-3 grid-cols-2 md:grid-cols-5">
        <v-card v-for="f in FORGES" :key="f.key" variant="tonal" :color="f.key === 'ours' ? 'primary' : undefined" class="p-4">
          <div class="text-title-small">
            {{ f.name }}
          </div>
          <div class="text-headline-small">
            {{ score(f.key) }}<span class="text-body-medium text-medium-emphasis"> / {{ allRows.length }}</span>
          </div>
          <div class="text-body-small text-medium-emphasis">
            {{ t('fully there') }}
          </div>
        </v-card>
      </div>

      <div class="flex flex-wrap gap-4 text-body-small">
        <span v-for="(l, k) in LOOK" :key="k" class="flex items-center gap-1"><v-icon :icon="l.icon" :color="l.color" size="18" />{{ l.label }}</span>
        <span class="text-medium-emphasis">{{ t('GitLab CE is its free tier; GitHub is github.com\'s free plan.') }}</span>
      </div>

      <v-card variant="outlined" class="border-outline-variant overflow-x-auto">
        <table class="forge-table">
          <thead>
            <tr>
              <th class="sticky left-0 bg-surface z-1 text-left">
                {{ t('Feature') }}
              </th>
              <th v-for="f in FORGES" :key="f.key" :class="{ 'text-primary': f.key === 'ours' }">
                {{ f.name }}
              </th>
            </tr>
          </thead>
          <tbody v-for="s in SECTIONS" :key="s.title">
            <tr>
              <th :colspan="FORGES.length + 1" class="section text-left">
                {{ s.title }}
              </th>
            </tr>
            <tr v-for="r in s.rows" :key="r.feature">
              <td class="sticky left-0 bg-surface z-1 feature">
                {{ r.feature }}
              </td>
              <td v-for="f in FORGES" :key="f.key" :class="{ ours: f.key === 'ours' }">
                <div class="flex flex-col items-center gap-0.5 text-center">
                  <v-icon :icon="LOOK[mark(r[f.key])].icon" :color="LOOK[mark(r[f.key])].color" size="20" :aria-label="LOOK[mark(r[f.key])].label" />
                  <span v-if="note(r[f.key])" class="text-label-small text-medium-emphasis">{{ note(r[f.key]) }}</span>
                </div>
              </td>
            </tr>
          </tbody>
        </table>
      </v-card>
    </section>
  </div>
</template>

<style scoped>
.bar-row {
  display: grid;
  grid-template-columns: minmax(6rem, 10rem) 1fr 5.5rem;
  align-items: center;
  gap: 0.75rem;
}
/* Rounded at the data end only, anchored to the baseline. */
.bar {
  height: 100%;
  min-width: 2px;
  border-radius: 0 4px 4px 0;
}
.forge-table {
  width: 100%;
  min-width: 52rem;
  border-collapse: collapse;
}
.forge-table th,
.forge-table td {
  padding: 0.5rem 0.75rem;
  border-bottom: thin solid rgba(var(--v-border-color), var(--v-border-opacity));
  vertical-align: middle;
}
.forge-table thead th {
  font-weight: 600;
}
.forge-table .feature {
  min-width: 14rem;
  max-width: 18rem;
}
.forge-table .section {
  background: rgb(var(--v-theme-surface-container-low));
  font-weight: 600;
}
.forge-table td.ours {
  background: rgba(var(--v-theme-primary), 0.06);
}
@media (max-width: 599px) {
  .forge-table .feature {
    min-width: 9rem;
  }
  .bar-row {
    grid-template-columns: 6rem 1fr 4.5rem;
  }
}
</style>

<i18n lang="json">
{
  "en": {
    "/spend and /estimate, no stopwatch": "/spend and /estimate, no stopwatch",
    "A 7,000-line file": "A 7,000-line file",
    "A commit": "A commit",
    "A few built in": "A few built in",
    "A folder": "A folder",
    "A separate server": "A separate server",
    "A sum on the issue list": "A sum on the issue list",
    "Accounts and admin": "Accounts and admin",
    "Accounts made at the first sign-in": "Accounts made at the first sign-in",
    "After the push, the pages, the load and the clones, left alone for a minute": "After the push, the pages, the load and the clones, left alone for a minute",
    "All six pages": "All six pages",
    "And an app": "And an app",
    "Approvals don't block merging on Free": "Approvals don't block merging on Free",
    "Approve or ask for changes": "Approve or ask for changes",
    "Archive, rename and transfer repos": "Archive, rename and transfer repos",
    "Around it": "Around it",
    "Audit log": "Audit log",
    "Bare repos at hashed paths": "Bare repos at hashed paths",
    "Beside diffs only": "Beside diffs only",
    "Blame": "Blame",
    "Bot accounts, made by site admins": "Bot accounts, made by site admins",
    "Bots with a role": "Bots with a role",
    "Branches and tags; zip/tar.gz download": "Branches and tags; zip/tar.gz download",
    "Branding: logo, theme from one colour, every colour": "Branding: logo, theme from one colour, every colour",
    "Browser push notifications": "Browser push notifications",
    "Built in": "Built in",
    "Built in, Free since 19.2": "Built in, Free since 19.2",
    "Built in, or OpenSSH": "Built in, or OpenSSH",
    "CPU when idle (one core)": "CPU when idle (one core)",
    "Clone git/git": "Clone git/git",
    "Clone, depth 1 (as CI does)": "Clone, depth 1 (as CI does)",
    "Code search": "Code search",
    "Command palette (⌘K)": "Command palette (⌘K)",
    "Community servers": "Community servers",
    "Compared with other forges": "Compared with other forges",
    "Confidential issues": "Confidential issues",
    "Create a branch from an issue": "Create a branch from an issue",
    "Custom CSS and templates": "Custom CSS and templates",
    "Daily, weekly, monthly": "Daily, weekly, monthly",
    "Database": "Database",
    "Diffs: split or unified, file tree, highlighting": "Diffs: split or unified, file tree, highlighting",
    "Disk with git/git": "Disk with git/git",
    "Docker image": "Docker image",
    "Each forge on 4 of its cores, as on a small server (GitLab starts a worker per core it sees); the browser, the load and the git clients on the others. Nothing else ran meanwhile.": "Each forge on 4 of its cores, as on a small server (GitLab starts a worker per core it sees); the browser, the load and the git clients on the others. Nothing else ran meanwhile.",
    "Each forge's official image as its docs install it, nothing tuned: SQLite for Gitea and Forgejo, the Omnibus image for GitLab. \"Tuned down\" is GitLab with its docs' memory-constrained settings (one Puma process, ten Sidekiq threads, no Prometheus).": "Each forge's official image as its docs install it, nothing tuned: SQLite for Gitea and Forgejo, the Omnibus image for GitLab. \"Tuned down\" is GitLab with its docs' memory-constrained settings (one Puma process, ten Sidekiq threads, no Prometheus).",
    "Early: following repos": "Early: following repos",
    "Edit, upload, rename and delete files in the browser": "Edit, upload, rename and delete files in the browser",
    "Eleven, each light and dark, per person": "Eleven, each light and dark, per person",
    "English and Slovenian; each person picks": "English and Slovenian; each person picks",
    "English only": "English only",
    "Enterprise Server": "Enterprise Server",
    "Feature": "Feature",
    "Federation": "Federation",
    "File tree beside the code": "File tree beside the code",
    "Files, branches, repos, pages, code": "Files, branches, repos, pages, code",
    "Fine-grained tokens, apps": "Fine-grained tokens, apps",
    "First start": "First start",
    "Folders, uploads, search": "Folders, uploads, search",
    "Footprint": "Footprint",
    "Forgejo Actions": "Forgejo Actions",
    "Forks, pull requests from them": "Forks, pull requests from them",
    "From navigating until the content shows, empty cache, added up": "From navigating until the content shows, empty cache, added up",
    "Gists": "Gists",
    "Git LFS": "Git LFS",
    "Git-backed, clonable": "Git-backed, clonable",
    "GitLab CE is its free tier; GitHub is github.com's free plan.": "GitLab CE is its free tier; GitHub is github.com's free plan.",
    "Gitea Actions": "Gitea Actions",
    "Gitea's and Forgejo's runner, same workflows, artifacts": "Gitea's and Forgejo's runner, same workflows, artifacts",
    "Go to file": "Go to file",
    "Go to file, repo switcher": "Go to file, repo switcher",
    "Group wikis are a paid tier": "Group wikis are a paid tier",
    "Hardlinked; their pull requests run no CI yet": "Hardlinked; their pull requests run no CI yet",
    "Hosted; Enterprise Server is a VM": "Hosted; Enterprise Server is a VM",
    "How it feels": "How it feels",
    "How it was measured": "How it was measured",
    "In a new pull request": "In a new pull request",
    "In its phone app": "In its phone app",
    "In v18": "In v18",
    "Issues and planning": "Issues and planning",
    "Issues with labels, several assignees": "Issues with labels, several assignees",
    "Its own; dark theme": "Its own; dark theme",
    "Kanban boards": "Kanban boards",
    "Kova next to Gitea, Forgejo and GitLab": "Kova next to Gitea, Forgejo and GitLab",
    "Languages": "Languages",
    "Light, dark, colour-blind": "Light, dark, colour-blind",
    "Light, dark, navigation colours": "Light, dark, navigation colours",
    "Line comments, threads, resolve": "Line comments, threads, resolve",
    "Load: 16 clients asking one after another for 15 seconds; requests a second and the 99th percentile.": "Load: 16 clients asking one after another for 15 seconds; requests a second and the 99th percentile.",
    "Logo and messages": "Logo and messages",
    "MCP server for AI assistants": "MCP server for AI assistants",
    "Markdown editor: toolbar, preview, pasted pictures": "Markdown editor: toolbar, preview, pasted pictures",
    "Material 3 design, light and dark": "Material 3 design, light and dark",
    "Measured": "Measured",
    "Measured on one machine: the same repository, {name} ({commits} commits, {files} files, {refs} branches and tags), pushed into each, then the same pages, clones and load, one forge at a time from an empty volume. Then what each one offers, checked against its docs and UI at the version measured.": "Measured on one machine: the same repository, {name} ({commits} commits, {files} files, {refs} branches and tags), pushed into each, then the same pages, clones and load, one forge at a time from an empty volume. Then what each one offers, checked against its docs and UI at the version measured.",
    "Memory is what docker stats shows: the container's memory without the page cache the kernel can drop.": "Memory is what docker stats shows: the container's memory without the page cache the kernel can drop.",
    "Memory when idle": "Memory when idle",
    "Memory, at most under load": "Memory, at most under load",
    "Memory, idle after use": "Memory, idle after use",
    "Memory, idle and empty": "Memory, idle and empty",
    "Merge, squash, rebase": "Merge, squash, rebase",
    "Milestones with progress": "Milestones with progress",
    "Move an issue to another repo": "Move an issue to another repo",
    "Nested teams only": "Nested teams only",
    "No": "No",
    "No search": "No search",
    "Not a goal": "Not a goal",
    "One Go binary and git (and OpenSSH in the image)": "One Go binary and git (and OpenSSH in the image)",
    "One Node process and git": "One Node process and git",
    "One assignee on Free": "One assignee on Free",
    "One container, one volume": "One container, one volume",
    "One group board on Free": "One group board on Free",
    "One image, three volumes": "One image, three volumes",
    "OpenSSH, or gitlab-sshd": "OpenSSH, or gitlab-sshd",
    "Organization and repo access tokens": "Organization and repo access tokens",
    "Organizations and teams": "Organizations and teams",
    "Organizations; more on Enterprise": "Organizations; more on Enterprise",
    "Package registry": "Package registry",
    "Pages: first visit / coming back, and what a first visit downloads": "Pages: first visit / coming back, and what a first visit downloads",
    "Pages: from navigating until the page's content is visible (a line of the file, the README's title, the newest commit), in a fresh browser profile, median of five after one that warms the server. Downloads are those of the first visit until the network is quiet. Straight to the container, no proxy in front.": "Pages: from navigating until the page's content is visible (a line of the file, the README's title, the newest commit), in a fresh browser profile, median of five after one that warms the server. Downloads are those of the first visit until the network is quiet. Straight to the container, no proxy in front.",
    "Pajamas; dark mode": "Pajamas; dark mode",
    "Partly": "Partly",
    "Passkeys and security keys": "Passkeys and security keys",
    "Pending reviews, files marked viewed": "Pending reviews, files marked viewed",
    "Per organization, no CSV": "Per organization, no CSV",
    "Per project": "Per project",
    "Per project; wider needs Elasticsearch or Zoekt": "Per project; wider needs Elasticsearch or Zoekt",
    "Per repo (git grep)": "Per repo (git grep)",
    "Per repo and across an organization; drag, keyboard, phones": "Per repo and across an organization; drag, keyboard, phones",
    "Per repo; an indexer for all repos": "Per repo; an indexer for all repos",
    "Phone layout with bottom navigation, installable": "Phone layout with bottom navigation, installable",
    "Pipelines must pass; external checks are Ultimate": "Pipelines must pass; external checks are Ultimate",
    "Plain git repos on disk": "Plain git repos on disk",
    "Planned": "Planned",
    "PostgreSQL only": "PostgreSQL only",
    "Primer; dark mode": "Primer; dark mode",
    "Private repos need a paid plan": "Private repos need a paid plan",
    "Processes running": "Processes running",
    "Projects": "Projects",
    "Projects, per repo or organization": "Projects, per repo or organization",
    "Protected branches: who pushes, who merges, approvals": "Protected branches: who pushes, who merges, approvals",
    "Protocol v2, partial clones": "Protocol v2, partial clones",
    "Pull and push mirrors": "Pull and push mirrors",
    "Pull mirrors are a paid tier": "Pull mirrors are a paid tier",
    "Pull requests and review": "Pull requests and review",
    "Puma, Sidekiq, Gitaly, Workhorse, PostgreSQL, Redis, NGINX and more": "Puma, Sidekiq, Gitaly, Workhorse, PostgreSQL, Redis, NGINX and more",
    "Push git/git (HTTP)": "Push git/git (HTTP)",
    "Pushing git/git": "Pushing git/git",
    "Raw file": "Raw file",
    "Releases with files": "Releases with files",
    "Repeating issues": "Repeating issues",
    "Repository home": "Repository home",
    "Required approvals are a paid tier": "Required approvals are a paid tier",
    "Required status checks": "Required status checks",
    "Resolve conflicts in the browser": "Resolve conflicts in the browser",
    "Restart": "Restart",
    "Revert a commit onto a branch": "Revert a commit onto a branch",
    "Revert a merged pull request": "Revert a merged pull request",
    "Roles and teams reach down": "Roles and teams reach down",
    "Running it": "Running it",
    "SQLite, MySQL, PostgreSQL": "SQLite, MySQL, PostgreSQL",
    "SQLite, MySQL, PostgreSQL, MSSQL": "SQLite, MySQL, PostgreSQL, MSSQL",
    "SQLite, built into Node": "SQLite, built into Node",
    "SSH without an extra server": "SSH without an extra server",
    "Security advisories": "Security advisories",
    "Sessions you can sign out remotely": "Sessions you can sign out remotely",
    "Several lines at once; on commits too": "Several lines at once; on commits too",
    "Sign in with GitHub, Google, OpenID Connect": "Sign in with GitHub, Google, OpenID Connect",
    "Sign-ins only on Free": "Sign-ins only on Free",
    "Sign-ins, accounts, repositories, settings": "Sign-ins, accounts, repositories, settings",
    "Since 28, off by default": "Since 28, off by default",
    "Six pages, first visit": "Six pages, first visit",
    "Slack and Discord formats too": "Slack and Discord formats too",
    "Subgroups (nested organizations)": "Subgroups (nested organizations)",
    "Suggested changes, applied with a click": "Suggested changes, applied with a click",
    "Text files": "Text files",
    "Themes": "Themes",
    "Time reports: periods, people, CSV, hourly rate": "Time reports: periods, people, CSV, hourly rate",
    "Time tracking with a stopwatch": "Time tracking with a stopwatch",
    "Tokens limited to chosen repos": "Tokens limited to chosen repos",
    "Two-factor sign-in (TOTP)": "Two-factor sign-in (TOTP)",
    "Under load (16 at once, 15 s)": "Under load (16 at once, 15 s)",
    "Virtualized, searchable; drag to move files": "Virtualized, searchable; drag to move files",
    "Webhooks, notifications, email": "Webhooks, notifications, email",
    "What docker pull downloads, unpacked": "What docker pull downloads, unpacked",
    "What each one offers": "What each one offers",
    "What runs": "What runs",
    "Without a worktree": "Without a worktree",
    "Yes": "Yes",
    "fully there": "fully there",
    "owner/name.git, clonable without the app": "owner/name.git, clonable without the app",
    "{commits} commits and {refs} branches and tags into an empty repo": "{commits} commits and {refs} branches and tags into an empty repo",
    "{count} request | {count} requests": "{count} request | {count} requests",
    "{cpu}, {ram} GB RAM, Docker {docker}, {browser}; {date}.": "{cpu}, {ram} GB RAM, Docker {docker}, {browser}; {date}.",
    "{note}. Shorter is better.": "{note}. Shorter is better.",
    "“Fixes #12” closes the issue on merge": "“Fixes #12” closes the issue on merge"
  },
  "sl": {
    "/spend and /estimate, no stopwatch": "/spend in /estimate, brez štoparice",
    "A 7,000-line file": "Datoteka s 7.000 vrsticami",
    "A commit": "Commit",
    "A few built in": "Nekaj vgrajenih",
    "A folder": "Mapa",
    "A separate server": "Ločen strežnik",
    "A sum on the issue list": "Vsota na seznamu zadev",
    "Accounts and admin": "Računi in skrbništvo",
    "Accounts made at the first sign-in": "Računi se ustvarijo ob prvi prijavi",
    "After the push, the pages, the load and the clones, left alone for a minute": "Po potisku, straneh, obremenitvi in klonih, nato minuto pri miru",
    "All six pages": "Vseh šest strani",
    "And an app": "In aplikacija",
    "Approvals don't block merging on Free": "Odobritve v brezplačni različici ne preprečujejo združitve",
    "Approve or ask for changes": "Odobri ali zahtevaj spremembe",
    "Archive, rename and transfer repos": "Arhiviranje, preimenovanje in prenos repozitorijev",
    "Around it": "Okoli njega",
    "Audit log": "Revizijski dnevnik",
    "Bare repos at hashed paths": "Goli repozitoriji na zgoščenih poteh",
    "Beside diffs only": "Samo ob razlikah",
    "Blame": "Avtorstvo",
    "Bot accounts, made by site admins": "Računi botov, ki jih ustvarijo skrbniki strani",
    "Bots with a role": "Boti z vlogo",
    "Branches and tags; zip/tar.gz download": "Veje in značke; prenos zip/tar.gz",
    "Branding: logo, theme from one colour, every colour": "Celostna podoba: logotip, tema iz ene barve, vse barve",
    "Browser push notifications": "Potisna obvestila brskalnika",
    "Built in": "Vgrajeno",
    "Built in, Free since 19.2": "Vgrajeno, v brezplačni različici od 19.2",
    "Built in, or OpenSSH": "Vgrajen ali OpenSSH",
    "CPU when idle (one core)": "CPE v mirovanju (eno jedro)",
    "Clone git/git": "Kloniranje git/git",
    "Clone, depth 1 (as CI does)": "Kloniranje, globina 1 (kot pri CI)",
    "Code search": "Iskanje po kodi",
    "Command palette (⌘K)": "Ukazna paleta (⌘K)",
    "Community servers": "Strežniki skupnosti",
    "Compared with other forges": "V primerjavi z drugimi platformami",
    "Confidential issues": "Zaupne zadeve",
    "Create a branch from an issue": "Ustvari vejo iz zadeve",
    "Custom CSS and templates": "CSS in predloge po meri",
    "Daily, weekly, monthly": "Dnevno, tedensko, mesečno",
    "Database": "Podatkovna baza",
    "Diffs: split or unified, file tree, highlighting": "Razlike: ločene ali poenotene, drevo datotek, poudarjanje",
    "Disk with git/git": "Disk z git/git",
    "Docker image": "Slika Docker",
    "Each forge on 4 of its cores, as on a small server (GitLab starts a worker per core it sees); the browser, the load and the git clients on the others. Nothing else ran meanwhile.": "Vsaka platforma na 4 svojih jedrih, kot na majhnem strežniku (GitLab zažene po en delavni proces na vsako jedro, ki ga vidi); brskalnik, obremenitev in odjemalci git na ostalih. Medtem ni teklo nič drugega.",
    "Each forge's official image as its docs install it, nothing tuned: SQLite for Gitea and Forgejo, the Omnibus image for GitLab. \"Tuned down\" is GitLab with its docs' memory-constrained settings (one Puma process, ten Sidekiq threads, no Prometheus).": "Uradna slika vsake platforme, nameščena po njeni dokumentaciji, nič prilagojeno: SQLite za Gitea in Forgejo, slika Omnibus za GitLab. »Okleščen« je GitLab z nastavitvami za malo pomnilnika iz njegove dokumentacije (en proces Puma, deset niti Sidekiq, brez Prometheusa).",
    "Early: following repos": "Zgodnje: spremljanje repozitorijev",
    "Edit, upload, rename and delete files in the browser": "Urejanje, nalaganje, preimenovanje in brisanje datotek v brskalniku",
    "Eleven, each light and dark, per person": "Enajst, vsaka svetla in temna, za vsako osebo posebej",
    "English and Slovenian; each person picks": "Angleščina in slovenščina; vsak izbere sam",
    "English only": "Samo angleščina",
    "Enterprise Server": "Enterprise Server",
    "Feature": "Funkcija",
    "Federation": "Federacija",
    "File tree beside the code": "Drevo datotek ob kodi",
    "Files, branches, repos, pages, code": "Datoteke, veje, repozitoriji, strani, koda",
    "Fine-grained tokens, apps": "Natančni žetoni, aplikacije",
    "First start": "Prvi zagon",
    "Folders, uploads, search": "Mape, nalaganje, iskanje",
    "Footprint": "Poraba virov",
    "Forgejo Actions": "Forgejo Actions",
    "Forks, pull requests from them": "Razcepi in zahteve za združitev iz njih",
    "From navigating until the content shows, empty cache, added up": "Od navigacije do prikaza vsebine, prazen predpomnilnik, seštevek",
    "Gists": "Gisti",
    "Git LFS": "Git LFS",
    "Git-backed, clonable": "V gitu, z možnostjo kloniranja",
    "GitLab CE is its free tier; GitHub is github.com's free plan.": "GitLab CE je njegova brezplačna različica; GitHub je brezplačni paket github.com.",
    "Gitea Actions": "Gitea Actions",
    "Gitea's and Forgejo's runner, same workflows, artifacts": "Izvajalec Gitee in Forgeja, isti delovni tokovi, artefakti",
    "Go to file": "Pojdi na datoteko",
    "Go to file, repo switcher": "Pojdi na datoteko, preklopnik repozitorijev",
    "Group wikis are a paid tier": "Wikiji skupin so plačljivi",
    "Hardlinked; their pull requests run no CI yet": "Trde povezave; njihove zahteve za združitev še ne zaganjajo CI",
    "Hosted; Enterprise Server is a VM": "Gostovano; Enterprise Server je navidezni stroj",
    "How it feels": "Občutek",
    "How it was measured": "Kako je bilo izmerjeno",
    "In a new pull request": "V novi zahtevi za združitev",
    "In its phone app": "V aplikaciji na telefonu",
    "In v18": "V v18",
    "Issues and planning": "Zadeve in načrtovanje",
    "Issues with labels, several assignees": "Zadeve z oznakami, več dodeljenih",
    "Its own; dark theme": "Lastna; temna tema",
    "Kanban boards": "Table kanban",
    "Kova next to Gitea, Forgejo and GitLab": "Kova ob Gitei, Forgeju in GitLabu",
    "Languages": "Jeziki",
    "Light, dark, colour-blind": "Svetla, temna, za barvno slepe",
    "Light, dark, navigation colours": "Svetla, temna, barve navigacije",
    "Line comments, threads, resolve": "Komentarji vrstic, niti, razreševanje",
    "Load: 16 clients asking one after another for 15 seconds; requests a second and the 99th percentile.": "Obremenitev: 16 odjemalcev, ki 15 sekund sprašujejo drug za drugim; zahteve na sekundo in 99. percentil.",
    "Logo and messages": "Logotip in sporočila",
    "MCP server for AI assistants": "Strežnik MCP za pomočnike UI",
    "Markdown editor: toolbar, preview, pasted pictures": "Urejevalnik markdown: orodna vrstica, predogled, prilepljene slike",
    "Material 3 design, light and dark": "Oblikovanje Material 3, svetla in temna",
    "Measured": "Izmerjeno",
    "Measured on one machine: the same repository, {name} ({commits} commits, {files} files, {refs} branches and tags), pushed into each, then the same pages, clones and load, one forge at a time from an empty volume. Then what each one offers, checked against its docs and UI at the version measured.": "Izmerjeno na enem računalniku: isti repozitorij, {name} ({commits} commitov, {files} datotek, {refs} vej in značk), potisnjen v vsako, nato iste strani, kloni in obremenitev, ena platforma naenkrat s praznega nosilca. Nato, kaj vsaka ponuja, preverjeno v njeni dokumentaciji in vmesniku v izmerjeni različici.",
    "Memory is what docker stats shows: the container's memory without the page cache the kernel can drop.": "Pomnilnik je, kar pokaže docker stats: pomnilnik vsebnika brez predpomnilnika strani, ki ga jedro lahko sprosti.",
    "Memory when idle": "Pomnilnik v mirovanju",
    "Memory, at most under load": "Pomnilnik, največ pod obremenitvijo",
    "Memory, idle after use": "Pomnilnik, v mirovanju po uporabi",
    "Memory, idle and empty": "Pomnilnik, v mirovanju in prazen",
    "Merge, squash, rebase": "Združitev, stiskanje, prestavitev",
    "Milestones with progress": "Mejniki z napredkom",
    "Move an issue to another repo": "Premik zadeve v drug repozitorij",
    "Nested teams only": "Samo gnezdene ekipe",
    "No": "Ne",
    "No search": "Brez iskanja",
    "Not a goal": "Ni cilj",
    "One Go binary and git (and OpenSSH in the image)": "En binarni program Go in git (ter OpenSSH v sliki)",
    "One Node process and git": "En proces Node in git",
    "One assignee on Free": "En dodeljeni v brezplačni različici",
    "One container, one volume": "En vsebnik, en nosilec",
    "One group board on Free": "Ena skupinska tabla v brezplačni različici",
    "One image, three volumes": "Ena slika, trije nosilci",
    "OpenSSH, or gitlab-sshd": "OpenSSH ali gitlab-sshd",
    "Organization and repo access tokens": "Žetoni za dostop organizacij in repozitorijev",
    "Organizations and teams": "Organizacije in ekipe",
    "Organizations; more on Enterprise": "Organizacije; več v Enterprise",
    "Package registry": "Register paketov",
    "Pages: first visit / coming back, and what a first visit downloads": "Strani: prvi obisk / vrnitev in kaj prvi obisk prenese",
    "Pages: from navigating until the page's content is visible (a line of the file, the README's title, the newest commit), in a fresh browser profile, median of five after one that warms the server. Downloads are those of the first visit until the network is quiet. Straight to the container, no proxy in front.": "Strani: od navigacije do trenutka, ko je vsebina strani vidna (vrstica datoteke, naslov README, najnovejši commit), v svežem profilu brskalnika, mediana petih po enem, ki ogreje strežnik. Prenosi so tisti ob prvem obisku, dokler omrežje ne utihne. Neposredno do vsebnika, brez posredniškega strežnika.",
    "Pajamas; dark mode": "Pajamas; temni način",
    "Partly": "Delno",
    "Passkeys and security keys": "Ključi za dostop in varnostni ključi",
    "Pending reviews, files marked viewed": "Čakajoči pregledi, datoteke, označene kot pregledane",
    "Per organization, no CSV": "Po organizaciji, brez CSV",
    "Per project": "Po projektu",
    "Per project; wider needs Elasticsearch or Zoekt": "Po projektu; širše potrebuje Elasticsearch ali Zoekt",
    "Per repo (git grep)": "Po repozitoriju (git grep)",
    "Per repo and across an organization; drag, keyboard, phones": "Po repozitoriju in čez organizacijo; vlečenje, tipkovnica, telefoni",
    "Per repo; an indexer for all repos": "Po repozitoriju; indekser za vse repozitorije",
    "Phone layout with bottom navigation, installable": "Postavitev za telefon s spodnjo navigacijo, namestljiva",
    "Pipelines must pass; external checks are Ultimate": "Cevovodi morajo uspeti; zunanja preverjanja so v Ultimate",
    "Plain git repos on disk": "Navadni repozitoriji git na disku",
    "Planned": "Načrtovano",
    "PostgreSQL only": "Samo PostgreSQL",
    "Primer; dark mode": "Primer; temni način",
    "Private repos need a paid plan": "Zasebni repozitoriji zahtevajo plačljiv paket",
    "Processes running": "Procesi v teku",
    "Projects": "Projekti",
    "Projects, per repo or organization": "Projekti, po repozitoriju ali organizaciji",
    "Protected branches: who pushes, who merges, approvals": "Zaščitene veje: kdo potiska, kdo združuje, odobritve",
    "Protocol v2, partial clones": "Protokol v2, delni kloni",
    "Pull and push mirrors": "Zrcala za pridobivanje in potiskanje",
    "Pull mirrors are a paid tier": "Zrcala za pridobivanje so plačljiva",
    "Pull requests and review": "Zahteve za združitev in pregled",
    "Puma, Sidekiq, Gitaly, Workhorse, PostgreSQL, Redis, NGINX and more": "Puma, Sidekiq, Gitaly, Workhorse, PostgreSQL, Redis, NGINX in drugo",
    "Push git/git (HTTP)": "Potisk git/git (HTTP)",
    "Pushing git/git": "Potiskanje git/git",
    "Raw file": "Surova datoteka",
    "Releases with files": "Izdaje z datotekami",
    "Repeating issues": "Ponavljajoče se zadeve",
    "Repository home": "Domača stran repozitorija",
    "Required approvals are a paid tier": "Obvezne odobritve so plačljive",
    "Required status checks": "Obvezna preverjanja stanja",
    "Resolve conflicts in the browser": "Razreševanje konfliktov v brskalniku",
    "Restart": "Znova zaženi",
    "Revert a commit onto a branch": "Razveljavi commit na veji",
    "Revert a merged pull request": "Razveljavi združeno zahtevo za združitev",
    "Roles and teams reach down": "Vloge in ekipe segajo navzdol",
    "Running it": "Zagon",
    "SQLite, MySQL, PostgreSQL": "SQLite, MySQL, PostgreSQL",
    "SQLite, MySQL, PostgreSQL, MSSQL": "SQLite, MySQL, PostgreSQL, MSSQL",
    "SQLite, built into Node": "SQLite, vgrajen v Node",
    "SSH without an extra server": "SSH brez dodatnega strežnika",
    "Security advisories": "Varnostna obvestila",
    "Sessions you can sign out remotely": "Seje, ki jih lahko odjavite na daljavo",
    "Several lines at once; on commits too": "Več vrstic naenkrat; tudi na commitih",
    "Sign in with GitHub, Google, OpenID Connect": "Prijava z GitHubom, Googlom, OpenID Connect",
    "Sign-ins only on Free": "V brezplačni različici samo prijave",
    "Sign-ins, accounts, repositories, settings": "Prijave, računi, repozitoriji, nastavitve",
    "Since 28, off by default": "Od 28, privzeto izklopljeno",
    "Six pages, first visit": "Šest strani, prvi obisk",
    "Slack and Discord formats too": "Tudi obliki Slack in Discord",
    "Subgroups (nested organizations)": "Podskupine (gnezdene organizacije)",
    "Suggested changes, applied with a click": "Predlagane spremembe, uveljavljene s klikom",
    "Text files": "Besedilne datoteke",
    "Themes": "Teme",
    "Time reports: periods, people, CSV, hourly rate": "Poročila o času: obdobja, ljudje, CSV, urna postavka",
    "Time tracking with a stopwatch": "Beleženje časa s štoparico",
    "Tokens limited to chosen repos": "Žetoni, omejeni na izbrane repozitorije",
    "Two-factor sign-in (TOTP)": "Dvostopenjska prijava (TOTP)",
    "Under load (16 at once, 15 s)": "Pod obremenitvijo (16 hkrati, 15 s)",
    "Virtualized, searchable; drag to move files": "Virtualizirano, z iskanjem; datoteke premikate z vlečenjem",
    "Webhooks, notifications, email": "Webhooki, obvestila, e-pošta",
    "What docker pull downloads, unpacked": "Kar prenese docker pull, razpakirano",
    "What each one offers": "Kaj ponuja vsaka",
    "What runs": "Kaj teče",
    "Without a worktree": "Brez delovne kopije",
    "Yes": "Da",
    "fully there": "v celoti na voljo",
    "owner/name.git, clonable without the app": "lastnik/ime.git, mogoče klonirati brez aplikacije",
    "{commits} commits and {refs} branches and tags into an empty repo": "{commits} commitov ter {refs} vej in značk v prazen repozitorij",
    "{count} request | {count} requests": "{count} zahteva | {count} zahtevi | {count} zahteve | {count} zahtev",
    "{cpu}, {ram} GB RAM, Docker {docker}, {browser}; {date}.": "{cpu}, {ram} GB RAM, Docker {docker}, {browser}; {date}.",
    "{note}. Shorter is better.": "{note}. Manj je bolje.",
    "“Fixes #12” closes the issue on merge": "»Fixes #12« ob združitvi zapre zadevo"
  }
}
</i18n>
