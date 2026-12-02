<script setup lang="ts">
import { mdiCheckCircle, mdiCircleHalfFull, mdiClockOutline, mdiMinus } from '@mdi/js'
import results from '~~/scripts/bench/results.json'

// Not linked from anywhere yet: how Kova stands next to the others, for a landing page later. The numbers are
// scripts/bench/bench.mjs's, measured on one machine (results.json, read at build time); the features were checked
// against each one's docs, release notes and UI strings at the version measured (December 2026).
useHead({ title: 'Compared with other forges', meta: [{ name: 'robots', content: 'noindex' }] })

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
const PAGES = { home: 'Repository home', tree: 'A folder', file: 'A 7,000-line file', commits: 'History', commit: 'A commit', blame: 'Blame' } as const
const pageKeys = Object.keys(PAGES) as (keyof typeof PAGES)[]
/** The six pages' first visits added up: one number for "how long the pages take", each page weighing its own. */
const browsing = (f: Measured) => pageKeys.reduce((sum, p) => sum + (f.pages[p]?.browser?.coldMs ?? 0), 0)
const traffic = (f: Measured) => pageKeys.reduce((sum, p) => sum + (f.pages[p]?.browser?.kb ?? 0), 0)

// Lower is better everywhere here; Kova's bar in the accent, the others grey (one series, emphasis on ours).
const CHARTS = [
  { title: 'Memory when idle', note: 'After the push, the pages, the load and the clones, left alone for a minute', value: (f: Measured) => f.idleAfter.memMB, fmt: size },
  { title: 'Docker image', note: 'What docker pull downloads, unpacked', value: (f: Measured) => f.imageMB, fmt: size },
  { title: 'Pushing git/git', note: `${R.repo.commits.toLocaleString('en')} commits and ${R.repo.refs.toLocaleString('en')} branches and tags into an empty repo`, value: (f: Measured) => f.pushS, fmt: secs },
  { title: 'Six pages, first visit', note: 'From navigating until the content shows, empty cache, added up', value: browsing, fmt: ms },
]
function bars(chart: typeof CHARTS[number]) {
  const max = Math.max(...MEASURED.map(chart.value))
  return MEASURED.map(f => ({ key: f.key, name: f.name, value: chart.value(f), pct: Math.max(0.5, chart.value(f) / max * 100) })).toSorted((a, b) => a.value - b.value)
}

const TABLE: { group: string, rows: { label: string, cell: (f: Measured) => string }[] }[] = [
  {
    group: 'Footprint',
    rows: [
      { label: 'Docker image', cell: f => size(f.imageMB) },
      { label: 'Processes running', cell: f => String(f.processes) },
      { label: 'Memory, idle and empty', cell: f => size(f.idleEmpty.memMB) },
      { label: 'Memory, idle after use', cell: f => size(f.idleAfter.memMB) },
      { label: 'Memory, at most under load', cell: f => size(f.loadPeakMB) },
      { label: 'CPU when idle (one core)', cell: f => `${f.idleAfter.cpuPct.toFixed(1)} %` },
      { label: 'Disk with git/git', cell: f => size(f.diskMB) },
      { label: 'First start', cell: f => secs(f.firstStartS) },
      { label: 'Restart', cell: f => secs(f.restartS) },
    ],
  },
  {
    group: 'Git',
    rows: [
      { label: 'Push git/git (HTTP)', cell: f => secs(f.pushS) },
      { label: 'Clone git/git', cell: f => secs(f.clone.fullS) },
      { label: 'Clone, depth 1 (as CI does)', cell: f => secs(f.clone.shallowS) },
    ],
  },
  {
    group: 'Under load (16 at once, 15 s)',
    rows: [
      { label: 'Repository home', cell: f => loadCell(f.load.home) },
      { label: 'Raw file', cell: f => loadCell(f.load.raw) },
      { label: 'A 7,000-line file', cell: f => loadCell(f.load.file) },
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
    title: 'Running it',
    rows: [
      { feature: 'What runs', ours: ['yes', 'One Node process and git'], gitea: ['yes', 'One Go binary and git (and OpenSSH in the image)'], forgejo: ['yes', 'One Go binary and git (and OpenSSH in the image)'], gitlab: ['no', 'Puma, Sidekiq, Gitaly, Workhorse, PostgreSQL, Redis, NGINX and more'], github: ['no', 'Hosted; Enterprise Server is a VM'] },
      { feature: 'Database', ours: ['yes', 'SQLite, built into Node'], gitea: ['yes', 'SQLite, MySQL, PostgreSQL, MSSQL'], forgejo: ['yes', 'SQLite, MySQL, PostgreSQL'], gitlab: ['partial', 'PostgreSQL only'], github: 'no' },
      { feature: 'Plain git repos on disk', ours: ['yes', 'owner/name.git, clonable without the app'], gitea: 'yes', forgejo: 'yes', gitlab: ['partial', 'Bare repos at hashed paths'], github: 'no' },
      { feature: 'One container, one volume', ours: 'yes', gitea: 'yes', forgejo: 'yes', gitlab: ['partial', 'One image, three volumes'], github: 'no' },
    ],
  },
  {
    title: 'Code',
    rows: [
      { feature: 'File tree beside the code', ours: ['yes', 'Virtualized, searchable; drag to move files'], gitea: ['partial', 'No search'], forgejo: ['no', 'Beside diffs only'], gitlab: 'yes', github: 'yes' },
      { feature: 'Diffs: split or unified, file tree, highlighting', ours: 'yes', gitea: 'yes', forgejo: 'yes', gitlab: 'yes', github: 'yes' },
      { feature: 'Blame', ours: ['partial', 'Not highlighted yet'], gitea: 'yes', forgejo: 'yes', gitlab: 'yes', github: 'yes' },
      { feature: 'Branches and tags; zip/tar.gz download', ours: 'yes', gitea: 'yes', forgejo: 'yes', gitlab: 'yes', github: 'yes' },
      { feature: 'Code search', ours: ['yes', 'Per repo (git grep)'], gitea: ['yes', 'Per repo; an indexer for all repos'], forgejo: ['yes', 'Per repo; an indexer for all repos'], gitlab: ['partial', 'Per project; wider needs Elasticsearch or Zoekt'], github: 'yes' },
      { feature: 'Edit, upload, rename and delete files in the browser', ours: 'yes', gitea: 'yes', forgejo: 'yes', gitlab: 'yes', github: 'yes' },
      { feature: 'Git LFS', ours: 'yes', gitea: 'yes', forgejo: 'yes', gitlab: 'yes', github: 'yes' },
      { feature: 'Protocol v2, partial clones', ours: 'yes', gitea: 'yes', forgejo: 'yes', gitlab: 'yes', github: 'yes' },
      { feature: 'SSH without an extra server', ours: ['yes', 'Built in'], gitea: ['yes', 'Built in, or OpenSSH'], forgejo: ['yes', 'Built in, or OpenSSH'], gitlab: ['partial', 'OpenSSH, or gitlab-sshd'], github: 'yes' },
      { feature: 'Archive, rename and transfer repos', ours: ['partial', 'Old URLs don\'t redirect yet'], gitea: 'yes', forgejo: 'yes', gitlab: 'yes', github: 'yes' },
      { feature: 'Pull and push mirrors', ours: 'yes', gitea: 'yes', forgejo: 'yes', gitlab: ['partial', 'Pull mirrors are a paid tier'], github: 'no' },
      { feature: 'Wiki', ours: ['yes', 'Folders, uploads, search'], gitea: ['yes', 'No search'], forgejo: 'yes', gitlab: ['yes', 'Group wikis are a paid tier'], github: 'yes' },
      { feature: 'Snippets', ours: ['yes', 'Git-backed, clonable'], gitea: 'no', forgejo: 'no', gitlab: 'yes', github: ['yes', 'Gists'] },
    ],
  },
  {
    title: 'Pull requests and review',
    rows: [
      { feature: 'Merge, squash, rebase', ours: ['yes', 'Without a worktree'], gitea: 'yes', forgejo: 'yes', gitlab: 'yes', github: 'yes' },
      { feature: 'Approve or ask for changes', ours: 'yes', gitea: 'yes', forgejo: 'yes', gitlab: ['partial', 'Approvals don\'t block merging on Free'], github: 'yes' },
      { feature: 'Line comments, threads, resolve', ours: ['yes', 'Several lines at once; on commits too'], gitea: 'yes', forgejo: 'yes', gitlab: 'yes', github: 'yes' },
      { feature: 'Pending reviews, files marked viewed', ours: 'yes', gitea: 'yes', forgejo: 'yes', gitlab: 'yes', github: 'yes' },
      { feature: 'Suggested changes, applied with a click', ours: 'yes', gitea: 'no', forgejo: ['planned', 'In v18'], gitlab: 'yes', github: 'yes' },
      { feature: 'Resolve conflicts in the browser', ours: ['yes', 'Text files'], gitea: 'no', forgejo: 'no', gitlab: 'yes', github: 'yes' },
      { feature: 'Revert a merged pull request', ours: ['yes', 'In a new pull request'], gitea: ['partial', 'Revert a commit onto a branch'], forgejo: ['partial', 'Revert a commit onto a branch'], gitlab: 'yes', github: 'yes' },
      { feature: 'Protected branches: who pushes, who merges, approvals', ours: 'yes', gitea: 'yes', forgejo: 'yes', gitlab: ['partial', 'Required approvals are a paid tier'], github: ['partial', 'Private repos need a paid plan'] },
      { feature: 'Required status checks', ours: 'yes', gitea: 'yes', forgejo: 'yes', gitlab: ['partial', 'Pipelines must pass; external checks are Ultimate'], github: 'yes' },
      { feature: '"Fixes #12" closes the issue on merge', ours: 'yes', gitea: 'yes', forgejo: 'yes', gitlab: 'yes', github: 'yes' },
    ],
  },
  {
    title: 'Issues and planning',
    rows: [
      { feature: 'Issues with labels, several assignees', ours: 'yes', gitea: 'yes', forgejo: 'yes', gitlab: ['partial', 'One assignee on Free'], github: 'yes' },
      { feature: 'Markdown editor: toolbar, preview, pasted pictures', ours: 'yes', gitea: 'yes', forgejo: 'yes', gitlab: 'yes', github: 'yes' },
      { feature: 'Kanban boards', ours: ['yes', 'Per repo and across an organization; drag, keyboard, phones'], gitea: ['yes', 'Projects, per repo or organization'], forgejo: ['yes', 'Projects, per repo or organization'], gitlab: ['yes', 'One group board on Free'], github: ['yes', 'Projects'] },
      { feature: 'Milestones with progress', ours: 'yes', gitea: 'yes', forgejo: 'yes', gitlab: 'yes', github: 'yes' },
      { feature: 'Confidential issues', ours: 'yes', gitea: 'no', forgejo: 'no', gitlab: 'yes', github: ['partial', 'Security advisories'] },
      { feature: 'Move an issue to another repo', ours: 'yes', gitea: 'no', forgejo: 'no', gitlab: 'yes', github: 'yes' },
      { feature: 'Create a branch from an issue', ours: 'yes', gitea: 'no', forgejo: 'no', gitlab: 'yes', github: 'yes' },
      { feature: 'Repeating issues', ours: ['yes', 'Daily, weekly, monthly'], gitea: 'no', forgejo: 'no', gitlab: 'no', github: 'no' },
      { feature: 'Time tracking with a stopwatch', ours: 'yes', gitea: 'yes', forgejo: 'yes', gitlab: ['partial', '/spend and /estimate, no stopwatch'], github: 'no' },
      { feature: 'Time reports: periods, people, CSV, hourly rate', ours: 'yes', gitea: ['partial', 'Per organization, no CSV'], forgejo: ['partial', 'A sum on the issue list'], gitlab: ['partial', 'Per project'], github: 'no' },
    ],
  },
  {
    title: 'Around it',
    rows: [
      { feature: 'Releases with files', ours: 'yes', gitea: 'yes', forgejo: 'yes', gitlab: 'yes', github: 'yes' },
      { feature: 'Webhooks, notifications, email', ours: ['yes', 'Slack and Discord formats too'], gitea: 'yes', forgejo: 'yes', gitlab: 'yes', github: 'yes' },
      { feature: 'Browser push notifications', ours: 'yes', gitea: 'no', forgejo: 'no', gitlab: 'no', github: ['no', 'In its phone app'] },
      { feature: 'CI/CD', ours: ['partial', 'Gitea\'s and Forgejo\'s runner, same workflows; no artifacts or cron yet'], gitea: ['yes', 'Gitea Actions'], forgejo: ['yes', 'Forgejo Actions'], gitlab: 'yes', github: 'yes' },
      { feature: 'MCP server for AI assistants', ours: ['yes', 'Built in'], gitea: ['partial', 'A separate server'], forgejo: ['partial', 'Community servers'], gitlab: ['yes', 'Built in, Free since 19.2'], github: 'yes' },
      { feature: 'Package registry', ours: ['no', 'Not a goal'], gitea: 'yes', forgejo: 'yes', gitlab: 'yes', github: 'yes' },
      { feature: 'Federation', ours: 'no', gitea: 'no', forgejo: ['partial', 'Early: following repos'], gitlab: 'no', github: 'no' },
    ],
  },
  {
    title: 'Accounts and admin',
    rows: [
      { feature: 'Two-factor sign-in (TOTP)', ours: 'yes', gitea: 'yes', forgejo: 'yes', gitlab: 'yes', github: 'yes' },
      { feature: 'Passkeys and security keys', ours: 'no', gitea: 'yes', forgejo: 'yes', gitlab: 'yes', github: 'yes' },
      { feature: 'Sessions you can sign out remotely', ours: 'yes', gitea: 'no', forgejo: 'no', gitlab: 'yes', github: 'yes' },
      { feature: 'Organizations and teams', ours: 'yes', gitea: 'yes', forgejo: 'yes', gitlab: 'yes', github: 'yes' },
      { feature: 'Subgroups (nested organizations)', ours: ['yes', 'Roles and teams reach down'], gitea: 'no', forgejo: 'no', gitlab: 'yes', github: ['partial', 'Nested teams only'] },
      { feature: 'Organization and repo access tokens', ours: ['yes', 'Bots with a role'], gitea: ['partial', 'Bot accounts, made by site admins'], forgejo: ['no', 'Tokens limited to chosen repos'], gitlab: 'yes', github: ['partial', 'Fine-grained tokens, apps'] },
      { feature: 'Sign in with GitHub, Google, OpenID Connect', ours: 'yes', gitea: 'yes', forgejo: 'yes', gitlab: 'yes', github: 'no' },
      { feature: 'LDAP', ours: 'no', gitea: 'yes', forgejo: 'yes', gitlab: 'yes', github: ['partial', 'Enterprise Server'] },
      { feature: 'Audit log', ours: 'no', gitea: ['yes', 'Since 28, off by default'], forgejo: 'no', gitlab: ['partial', 'Sign-ins only on Free'], github: ['partial', 'Organizations; more on Enterprise'] },
      { feature: 'Branding: logo, theme from one colour, every colour', ours: 'yes', gitea: ['partial', 'Custom CSS and templates'], forgejo: ['partial', 'Custom CSS and templates'], gitlab: ['partial', 'Logo and messages'], github: 'no' },
    ],
  },
  {
    title: 'How it feels',
    rows: [
      { feature: 'Material 3 design, light and dark', ours: 'yes', gitea: ['partial', 'Its own; dark theme'], forgejo: ['partial', 'Its own; dark theme'], gitlab: ['partial', 'Pajamas; dark mode'], github: ['partial', 'Primer; dark mode'] },
      { feature: 'Themes', ours: ['yes', 'Eleven, each light and dark, per person'], gitea: ['partial', 'Light, dark, colour-blind'], forgejo: ['partial', 'A few built in'], gitlab: ['partial', 'Light, dark, navigation colours'], github: ['partial', 'Light, dark, colour-blind'] },
      { feature: 'Phone layout with bottom navigation, installable', ours: 'yes', gitea: 'partial', forgejo: 'partial', gitlab: 'partial', github: ['partial', 'And an app'] },
      { feature: 'Command palette (⌘K)', ours: ['yes', 'Files, branches, repos, pages, code'], gitea: ['partial', 'Go to file, repo switcher'], forgejo: ['partial', 'Go to file'], gitlab: 'yes', github: 'yes' },
      { feature: 'Languages', ours: ['planned', 'English now'], gitea: 'yes', forgejo: 'yes', gitlab: 'yes', github: 'partial' },
    ],
  },
]

const LOOK: Record<Mark, { icon: string, color?: string, label: string }> = {
  yes: { icon: mdiCheckCircle, color: 'success', label: 'Yes' },
  partial: { icon: mdiCircleHalfFull, color: 'warning', label: 'Partly' },
  planned: { icon: mdiClockOutline, color: 'info', label: 'Planned' },
  no: { icon: mdiMinus, label: 'No' },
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
        Kova next to Gitea, Forgejo and GitLab
      </h1>
      <p class="text-body-large text-medium-emphasis max-w-[52rem]">
        Measured on one machine: the same repository, {{ R.repo.name }} ({{ R.repo.commits.toLocaleString('en') }} commits,
        {{ R.repo.files.toLocaleString('en') }} files, {{ R.repo.refs.toLocaleString('en') }} branches and tags), pushed into each,
        then the same pages, clones and load, one forge at a time from an empty volume. Then what each one offers, checked
        against its docs and UI at the version measured.
      </p>
    </header>

    <section class="flex flex-col gap-4">
      <h2 class="text-title-large">
        Measured
      </h2>
      <div class="grid gap-4 md:grid-cols-2">
        <v-card v-for="c in CHARTS" :key="c.title" variant="outlined" class="border-outline-variant p-4 flex flex-col gap-3">
          <div>
            <h3 class="text-title-medium">
              {{ c.title }}
            </h3>
            <p class="text-body-small text-medium-emphasis">
              {{ c.note }}. Shorter is better.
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
                Measured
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
                Pages: first visit / coming back, and what a first visit downloads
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
                    {{ kb(f.pages[p]!.browser!.kb) }}, {{ f.pages[p]!.browser!.requests }} requests
                  </div>
                </template>
              </td>
            </tr>
            <tr>
              <td class="sticky left-0 bg-surface z-1 feature">
                All six pages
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
          How it was measured
        </summary>
        <ul class="list-disc pl-6 mt-2 flex flex-col gap-1">
          <li>
            {{ R.machine.cpu }}, {{ R.machine.ramGB }} GB RAM, Docker {{ R.machine.docker }}, {{ R.machine.browser }};
            {{ MEASURED[0]?.date }}. Each forge on 4 of its cores, as on a small server (GitLab starts a worker per core it
            sees); the browser, the load and the git clients on the others. Nothing else ran meanwhile.
          </li>
          <li>
            Each forge's official image as its docs install it, nothing tuned: SQLite for Gitea and Forgejo, the Omnibus
            image for GitLab. "Tuned down" is GitLab with its docs' memory-constrained settings (one Puma process, ten
            Sidekiq threads, no Prometheus).
          </li>
          <li>Memory is what docker stats shows: the container's memory without the page cache the kernel can drop.</li>
          <li>
            Pages: from navigating until the page's content is visible (a line of the file, the README's title, the newest
            commit), in a fresh browser profile, median of five after one that warms the server. Downloads are those of
            the first visit until the network is quiet. Straight to the container, no proxy in front.
          </li>
          <li>Load: 16 clients asking one after another for 15 seconds; requests a second and the 99th percentile.</li>
          <li>
            Run it yourself: <code>scripts/bench/bench.mjs</code> (its header says how), results in
            <code>scripts/bench/results.json</code>.
          </li>
        </ul>
      </details>
    </section>

    <section class="flex flex-col gap-4">
      <h2 class="text-title-large">
        What each one offers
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
            fully there
          </div>
        </v-card>
      </div>

      <div class="flex flex-wrap gap-4 text-body-small">
        <span v-for="(l, k) in LOOK" :key="k" class="flex items-center gap-1"><v-icon :icon="l.icon" :color="l.color" size="18" />{{ l.label }}</span>
        <span class="text-medium-emphasis">GitLab CE is its free tier; GitHub is github.com's free plan.</span>
      </div>

      <v-card variant="outlined" class="border-outline-variant overflow-x-auto">
        <table class="forge-table">
          <thead>
            <tr>
              <th class="sticky left-0 bg-surface z-1 text-left">
                Feature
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
