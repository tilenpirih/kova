<script setup lang="ts">
import { mdiCheckCircle, mdiCircleHalfFull, mdiClockOutline, mdiMinus } from '@mdi/js'
import results from '~~/scripts/bench/results.json'

const { locale } = useI18n()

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
const PAGES = { home: t('Repository home'), tree: t('A folder'), file: t('A 7,000-line file'), commits: t('History'), commit: t('A commit'), blame: t('Blame') } as const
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
    return t('crashed ({rate}/s before)', { rate: Math.round(l.rps) })
  // GitLab's own rate limit on raw files answers 429 to most of them.
  return `${Math.round(l.rps)}/s, p99 ${ms(l.p99)}${l.errors ? `, ${t('{count} refused', { count: l.errors.toLocaleString(locale.value) })}` : ''}`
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
    title: t('Code'),
    rows: [
      { feature: t('File tree beside the code'), ours: ['yes', t('Virtualized, searchable; drag to move files')], gitea: ['partial', t('No search')], forgejo: ['no', t('Beside diffs only')], gitlab: 'yes', github: 'yes' },
      { feature: t('Diffs: split or unified, file tree, highlighting'), ours: 'yes', gitea: 'yes', forgejo: 'yes', gitlab: 'yes', github: 'yes' },
      { feature: t('Blame'), ours: 'yes', gitea: 'yes', forgejo: 'yes', gitlab: 'yes', github: 'yes' },
      { feature: t('Branches and tags; zip/tar.gz download'), ours: 'yes', gitea: 'yes', forgejo: 'yes', gitlab: 'yes', github: 'yes' },
      { feature: t('Code search'), ours: ['yes', t('One repo, or all you can see (git grep)')], gitea: ['yes', t('Per repo; an indexer for all repos')], forgejo: ['yes', t('Per repo; an indexer for all repos')], gitlab: ['partial', t('Per project; wider needs Elasticsearch or Zoekt')], github: 'yes' },
      { feature: t('Diagrams, math, Jupyter notebooks shown'), ours: 'yes', gitea: ['partial', t('Notebooks need an external program')], forgejo: ['partial', t('Notebooks need an external program')], gitlab: 'yes', github: 'yes' },
      { feature: t('Edit, upload, rename and delete files in the browser'), ours: 'yes', gitea: 'yes', forgejo: 'yes', gitlab: 'yes', github: 'yes' },
      { feature: t('Git LFS'), ours: 'yes', gitea: 'yes', forgejo: 'yes', gitlab: 'yes', github: 'yes' },
      { feature: t('Protocol v2, partial clones'), ours: 'yes', gitea: 'yes', forgejo: 'yes', gitlab: 'yes', github: 'yes' },
      { feature: t('SSH without an extra server'), ours: ['yes', t('Built in')], gitea: ['yes', t('Built in, or OpenSSH')], forgejo: ['yes', t('Built in, or OpenSSH')], gitlab: ['partial', t('OpenSSH, or gitlab-sshd')], github: 'yes' },
      { feature: t('Archive, rename and transfer repos'), ours: 'yes', gitea: 'yes', forgejo: 'yes', gitlab: 'yes', github: 'yes' },
      { feature: t('Pull and push mirrors'), ours: 'yes', gitea: 'yes', forgejo: 'yes', gitlab: ['partial', t('Pull mirrors are a paid tier')], github: 'no' },
      { feature: t('Wiki'), ours: ['yes', t('Folders, uploads, search')], gitea: ['yes', t('No search')], forgejo: 'yes', gitlab: ['yes', t('Group wikis are a paid tier')], github: 'yes' },
      { feature: t('Snippets'), ours: ['yes', t('Git-backed, clonable')], gitea: 'no', forgejo: 'no', gitlab: 'yes', github: ['yes', t('Gists')] },
      { feature: t('Signed commits, verified'), ours: ['yes', t('SSH and GPG keys')], gitea: 'yes', forgejo: 'yes', gitlab: 'yes', github: 'yes' },
      { feature: t('Template repositories'), ours: 'yes', gitea: 'yes', forgejo: 'yes', gitlab: ['partial', t('Templates of a group are a paid tier')], github: 'yes' },
    ],
  },
  {
    title: t('Pull requests and review'),
    rows: [
      { feature: t('Forks, pull requests from them'), ours: ['yes', t('Hardlinked; their CI runs without secrets, once allowed')], gitea: 'yes', forgejo: 'yes', gitlab: 'yes', github: 'yes' },
      { feature: t('Merge, squash, rebase'), ours: ['yes', t('Without a worktree')], gitea: 'yes', forgejo: 'yes', gitlab: 'yes', github: 'yes' },
      { feature: t('Approve or ask for changes'), ours: 'yes', gitea: 'yes', forgejo: 'yes', gitlab: ['partial', t('Approvals don\'t block merging on Free')], github: 'yes' },
      { feature: t('Line comments, threads, resolve'), ours: ['yes', t('Several lines at once; on commits too')], gitea: 'yes', forgejo: 'yes', gitlab: 'yes', github: 'yes' },
      { feature: t('Pending reviews, files marked viewed'), ours: 'yes', gitea: 'yes', forgejo: 'yes', gitlab: 'yes', github: 'yes' },
      { feature: t('Suggested changes, applied with a click'), ours: 'yes', gitea: 'no', forgejo: ['planned', t('In v18')], gitlab: 'yes', github: 'yes' },
      { feature: t('Resolve conflicts in the browser'), ours: ['yes', t('Text files')], gitea: 'no', forgejo: 'no', gitlab: 'yes', github: 'yes' },
      { feature: t('Revert a merged pull request'), ours: ['yes', t('In a new pull request')], gitea: ['partial', t('Revert a commit onto a branch')], forgejo: ['partial', t('Revert a commit onto a branch')], gitlab: 'yes', github: 'yes' },
      { feature: t('Cherry-pick or revert a commit in the browser'), ours: ['yes', t('Onto a branch, or a new one')], gitea: 'yes', forgejo: 'yes', gitlab: 'yes', github: ['no', t('Its desktop app does')] },
      { feature: t('Protected branches: who pushes, who merges, approvals'), ours: 'yes', gitea: 'yes', forgejo: 'yes', gitlab: ['partial', t('Required approvals are a paid tier')], github: ['partial', t('Private repos need a paid plan')] },
      { feature: t('Code owners asked for their review'), ours: 'yes', gitea: 'yes', forgejo: 'yes', gitlab: ['no', t('A paid tier')], github: ['partial', t('Private repos need a paid plan')] },
      { feature: t('Required status checks'), ours: 'yes', gitea: 'yes', forgejo: 'yes', gitlab: ['partial', t('Pipelines must pass; external checks are Ultimate')], github: 'yes' },
      { feature: t('Merge by itself once the checks are in'), ours: ['yes', t('Approvals too')], gitea: 'yes', forgejo: 'yes', gitlab: 'yes', github: ['partial', t('Private repos need a paid plan')] },
      { feature: t('“Fixes #12” closes the issue on merge'), ours: 'yes', gitea: 'yes', forgejo: 'yes', gitlab: 'yes', github: 'yes' },
    ],
  },
  {
    title: t('Issues and planning'),
    rows: [
      { feature: t('Issues with labels, several assignees'), ours: 'yes', gitea: 'yes', forgejo: 'yes', gitlab: ['partial', t('One assignee on Free')], github: 'yes' },
      { feature: t('Issue templates, forms with questions'), ours: ['yes', t('GitHub\'s YAML')], gitea: 'yes', forgejo: 'yes', gitlab: ['partial', t('Markdown templates, no forms')], github: 'yes' },
      { feature: t('Markdown editor: toolbar, preview, pasted pictures and videos'), ours: 'yes', gitea: 'yes', forgejo: 'yes', gitlab: 'yes', github: 'yes' },
      { feature: t('Kanban boards'), ours: ['yes', t('Per repo and across an organization; drag, keyboard, phones')], gitea: ['yes', t('Projects, per repo or organization')], forgejo: ['yes', t('Projects, per repo or organization')], gitlab: ['yes', t('One group board on Free')], github: ['yes', t('Projects')] },
      { feature: t('Milestones with progress'), ours: 'yes', gitea: 'yes', forgejo: 'yes', gitlab: 'yes', github: 'yes' },
      { feature: t('Confidential issues'), ours: 'yes', gitea: 'no', forgejo: 'no', gitlab: 'yes', github: ['partial', t('Security advisories')] },
      { feature: t('Pinned issues, locked conversations'), ours: 'yes', gitea: 'yes', forgejo: 'yes', gitlab: ['partial', t('Locked, not pinned')], github: 'yes' },
      { feature: t('Issues blocked by others'), ours: ['yes', t('Across repositories')], gitea: 'yes', forgejo: 'yes', gitlab: ['partial', t('Related issues; “blocks” is a paid tier')], github: 'yes' },
      { feature: t('Move an issue to another repo'), ours: 'yes', gitea: 'no', forgejo: 'no', gitlab: 'yes', github: 'yes' },
      { feature: t('Due dates'), ours: ['yes', t('People hear of it the day before')], gitea: 'yes', forgejo: 'yes', gitlab: 'yes', github: ['partial', t('Date fields in Projects')] },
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
      { feature: t('Webhooks, notifications, email'), ours: ['yes', t('Slack and Discord formats too; per repo or organization')], gitea: 'yes', forgejo: 'yes', gitlab: 'yes', github: 'yes' },
      { feature: t('Browser push notifications'), ours: 'yes', gitea: 'no', forgejo: 'no', gitlab: 'no', github: ['no', t('In its phone app')] },
      { feature: 'CI/CD', ours: ['yes', t('Gitea\'s and Forgejo\'s runner, same workflows, artifacts')], gitea: ['yes', t('Gitea Actions')], forgejo: ['yes', t('Forgejo Actions')], gitlab: 'yes', github: 'yes' },
      { feature: t('Move in with issues, pull requests, reviews'), ours: ['yes', t('From GitHub, GitLab, Gitea, Forgejo and Kova')], gitea: 'yes', forgejo: 'yes', gitlab: 'yes', github: ['partial', t('The code; more on Enterprise')] },
      { feature: t('Take a repo\'s issues, comments and releases out as a file'), ours: ['yes', t('In its settings, or by the API')], gitea: ['partial', t('A command on the server')], forgejo: ['partial', t('A command on the server')], gitlab: ['yes', t('Project export')], github: ['partial', t('Through its migrations API')] },
      { feature: t('MCP server for AI assistants'), ours: ['yes', t('Built in')], gitea: ['partial', t('A separate server')], forgejo: ['partial', t('Community servers')], gitlab: ['yes', t('Built in, Free since 19.2')], github: 'yes' },
      { feature: t('Package registry'), ours: ['no', t('Not a goal')], gitea: 'yes', forgejo: 'yes', gitlab: 'yes', github: 'yes' },
      { feature: t('Federation'), ours: 'no', gitea: 'no', forgejo: ['partial', t('Early: following repos')], gitlab: 'no', github: 'no' },
    ],
  },
  {
    title: t('Accounts and admin'),
    rows: [
      { feature: t('Two-factor sign-in (TOTP)'), ours: 'yes', gitea: 'yes', forgejo: 'yes', gitlab: 'yes', github: 'yes' },
      { feature: t('Two-factor sign-in required of everyone'), ours: 'yes', gitea: 'yes', forgejo: 'yes', gitlab: 'yes', github: ['yes', t('Per organization')] },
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
            <div v-for="b in bars(c)" :key="b.key" class="grid items-center gap-3 grid-cols-[6rem_1fr_4.5rem] sm:grid-cols-[minmax(6rem,10rem)_1fr_5.5rem]" role="listitem" :title="`${b.name}: ${c.fmt(b.value)}`">
              <span class="text-body-medium truncate" :class="{ 'font-600': b.key === 'kova' }">{{ b.name }}</span>
              <div class="h-3">
                <!-- Rounded at the data end only, anchored to the baseline. -->
                <div class="h-full min-w-0.5 rounded-r-1" :class="b.key === 'kova' ? 'bg-primary' : 'bg-outline'" :style="{ width: `${b.pct}%` }" />
              </div>
              <span class="text-body-medium text-right tabular-nums" :class="{ 'font-600': b.key === 'kova' }">{{ c.fmt(b.value) }}</span>
            </div>
          </div>
        </v-card>
      </div>

      <v-card variant="outlined" class="border-outline-variant overflow-x-auto">
        <table class="w-full min-w-208 border-collapse [&_:is(th,td)]:px-3 [&_:is(th,td)]:py-2 [&_:is(th,td)]:align-middle [&_:is(th,td)]:[border-bottom:thin_solid_rgba(var(--v-border-color),var(--v-border-opacity))] [&_th]:font-600">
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
              <th :colspan="MEASURED.length + 1" class="bg-surface-container-low text-left">
                {{ g.group }}
              </th>
            </tr>
            <tr v-for="r in g.rows" :key="r.label">
              <td class="sticky left-0 bg-surface z-1 min-w-36 sm:min-w-56 max-w-72">
                {{ r.label }}
              </td>
              <td v-for="f in MEASURED" :key="f.key" class="text-center tabular-nums" :class="{ 'bg-primary/6': f.key === 'kova' }">
                {{ r.cell(f) }}
              </td>
            </tr>
          </tbody>
          <tbody>
            <tr>
              <th :colspan="MEASURED.length + 1" class="bg-surface-container-low text-left">
                {{ t('Pages: first visit / coming back, and what a first visit downloads') }}
              </th>
            </tr>
            <tr v-for="p in pageKeys" :key="p">
              <td class="sticky left-0 bg-surface z-1 min-w-36 sm:min-w-56 max-w-72">
                {{ PAGES[p] }}
              </td>
              <td v-for="f in MEASURED" :key="f.key" class="text-center tabular-nums" :class="{ 'bg-primary/6': f.key === 'kova' }">
                <template v-if="f.pages[p]?.browser">
                  {{ ms(f.pages[p]!.browser!.coldMs) }} / {{ ms(f.pages[p]!.browser!.warmMs) }}
                  <div class="text-label-small text-medium-emphasis">
                    {{ kb(f.pages[p]!.browser!.kb) }}, {{ t('{count} request | {count} requests', f.pages[p]!.browser!.requests) }}
                  </div>
                </template>
              </td>
            </tr>
            <tr>
              <td class="sticky left-0 bg-surface z-1 min-w-36 sm:min-w-56 max-w-72">
                {{ t('All six pages') }}
              </td>
              <td v-for="f in MEASURED" :key="f.key" class="text-center tabular-nums font-500" :class="{ 'bg-primary/6': f.key === 'kova' }">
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

          <i18n-t keypath="Run it yourself: {script} (its header says how), results in {results}." tag="li">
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
        <table class="w-full min-w-208 border-collapse [&_:is(th,td)]:px-3 [&_:is(th,td)]:py-2 [&_:is(th,td)]:align-middle [&_:is(th,td)]:[border-bottom:thin_solid_rgba(var(--v-border-color),var(--v-border-opacity))] [&_th]:font-600">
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
              <th :colspan="FORGES.length + 1" class="bg-surface-container-low text-left">
                {{ s.title }}
              </th>
            </tr>
            <tr v-for="r in s.rows" :key="r.feature">
              <td class="sticky left-0 bg-surface z-1 min-w-36 sm:min-w-56 max-w-72">
                {{ r.feature }}
              </td>
              <td v-for="f in FORGES" :key="f.key" :class="{ 'bg-primary/6': f.key === 'ours' }">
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
