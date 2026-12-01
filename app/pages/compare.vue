<script setup lang="ts">
import { mdiCheckCircle, mdiCircleHalfFull, mdiClockOutline, mdiHelpCircleOutline, mdiMinus } from '@mdi/js'

// Not linked from anywhere yet: how this forge stands next to the others, feature by feature, for a landing page
// later. Ours comes from docs/plan.md. For the others only what's well known is filled in; "check" marks what to
// verify against their current docs before it goes public. Memory is measured, never copied from someone's claim.
useHead({ title: 'Compared with other forges', meta: [{ name: 'robots', content: 'noindex' }] })

type Mark = 'yes' | 'partial' | 'planned' | 'no' | 'check'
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
      { feature: 'Processes to run', ours: ['yes', 'One Node process and git'], gitea: ['yes', 'One Go binary and git'], forgejo: ['yes', 'One Go binary and git'], gitlab: ['no', 'Puma, Sidekiq, Gitaly, Workhorse, PostgreSQL, Redis, NGINX'], github: ['no', 'Hosted; Enterprise Server is a VM appliance'] },
      { feature: 'Database', ours: ['yes', 'SQLite, built into Node'], gitea: ['yes', 'SQLite, MySQL, PostgreSQL, MSSQL'], forgejo: ['yes', 'SQLite, MySQL, PostgreSQL'], gitlab: ['partial', 'PostgreSQL only'], github: 'no' },
      { feature: 'Memory when idle', ours: ['yes', '≈110 MB measured (production build, 3 repos)'], gitea: ['check', 'to measure on the same machine'], forgejo: ['check', 'to measure on the same machine'], gitlab: ['check', 'to measure; GitLab asks for several GB'], github: 'no' },
      { feature: 'Plain git repos on disk', ours: ['yes', 'owner/name.git, clonable without the app'], gitea: 'yes', forgejo: 'yes', gitlab: ['partial', 'Bare repos at hashed paths'], github: 'no' },
      { feature: 'One container, one volume', ours: 'planned', gitea: 'yes', forgejo: 'yes', gitlab: ['partial', 'Omnibus image, several volumes'], github: 'no' },
    ],
  },
  {
    title: 'Code',
    rows: [
      { feature: 'File tree beside the code (virtualized, searchable)', ours: 'yes', gitea: 'check', forgejo: 'check', gitlab: 'yes', github: 'yes' },
      { feature: 'Diffs: split or unified, file tree, highlighting', ours: 'yes', gitea: 'yes', forgejo: 'yes', gitlab: 'yes', github: 'yes' },
      { feature: 'Blame', ours: ['partial', 'Not highlighted yet'], gitea: 'yes', forgejo: 'yes', gitlab: 'yes', github: 'yes' },
      { feature: 'Branches and tags; zip/tar.gz download', ours: 'yes', gitea: 'yes', forgejo: 'yes', gitlab: 'yes', github: 'yes' },
      { feature: 'Code search', ours: ['yes', 'Per repo, git grep'], gitea: 'yes', forgejo: 'yes', gitlab: ['partial', 'Advanced search needs Elasticsearch'], github: 'yes' },
      { feature: 'Edit files in the browser', ours: 'planned', gitea: 'yes', forgejo: 'yes', gitlab: 'yes', github: 'yes' },
      { feature: 'Git LFS', ours: 'planned', gitea: 'yes', forgejo: 'yes', gitlab: 'yes', github: 'yes' },
      { feature: 'Stars and topics', ours: 'yes', gitea: 'yes', forgejo: 'yes', gitlab: 'yes', github: 'yes' },
      { feature: 'Archive, rename and transfer repos', ours: ['partial', 'Old URLs don\'t redirect yet'], gitea: 'yes', forgejo: 'yes', gitlab: 'yes', github: 'yes' },
      { feature: 'Mirrors', ours: 'planned', gitea: 'yes', forgejo: 'yes', gitlab: ['check', 'Pull mirrors in Free?'], github: 'no' },
    ],
  },
  {
    title: 'Git access',
    rows: [
      { feature: 'Clone and push over HTTP, access tokens', ours: 'yes', gitea: 'yes', forgejo: 'yes', gitlab: 'yes', github: 'yes' },
      { feature: 'SSH without an extra server', ours: ['yes', 'Built in (ssh2)'], gitea: ['yes', 'Built in, or OpenSSH'], forgejo: ['yes', 'Built in, or OpenSSH'], gitlab: ['partial', 'OpenSSH, or gitlab-sshd'], github: 'yes' },
      { feature: 'Protocol v2, partial clones', ours: 'yes', gitea: 'check', forgejo: 'check', gitlab: 'yes', github: 'yes' },
    ],
  },
  {
    title: 'Working together',
    rows: [
      { feature: 'Issues with labels, several assignees', ours: 'yes', gitea: 'yes', forgejo: 'yes', gitlab: ['partial', 'Several assignees is a paid tier'], github: 'yes' },
      { feature: 'Markdown editor: toolbar, preview, pasted pictures', ours: 'yes', gitea: 'yes', forgejo: 'yes', gitlab: 'yes', github: 'yes' },
      { feature: 'Kanban board', ours: ['yes', 'Per repo; drag, keyboard, phones'], gitea: 'yes', forgejo: 'yes', gitlab: ['yes', 'Several boards is a paid tier'], github: 'yes' },
      { feature: 'Time tracking with a stopwatch', ours: 'yes', gitea: 'yes', forgejo: 'yes', gitlab: ['partial', '/spend and /estimate, no stopwatch'], github: 'no' },
      { feature: 'Time reports: periods, CSV, hourly rate', ours: 'yes', gitea: ['check', 'Per issue and repo'], forgejo: 'check', gitlab: ['check', 'Timelogs report'], github: 'no' },
      { feature: 'Pull requests: merge, squash, rebase', ours: ['yes', 'Without a worktree (merge-tree, replay)'], gitea: 'yes', forgejo: 'yes', gitlab: 'yes', github: 'yes' },
      { feature: 'Reviews: approve, ask for changes', ours: 'yes', gitea: 'yes', forgejo: 'yes', gitlab: ['partial', 'Required approvals are a paid tier'], github: 'yes' },
      { feature: 'Comments on lines of a diff', ours: ['partial', 'Threads; no suggestions or resolve yet'], gitea: 'yes', forgejo: 'yes', gitlab: 'yes', github: 'yes' },
      { feature: 'Protected branches: who pushes, who merges, approvals', ours: 'yes', gitea: 'yes', forgejo: 'yes', gitlab: ['partial', 'Push and merge roles; approval rules paid'], github: ['partial', 'Private repos need a paid plan'] },
      { feature: '"Fixes #12" closes the issue on merge', ours: 'yes', gitea: 'yes', forgejo: 'yes', gitlab: 'yes', github: 'yes' },
      { feature: 'Your issues across all repos', ours: 'yes', gitea: 'yes', forgejo: 'yes', gitlab: 'yes', github: 'yes' },
      { feature: 'Milestones with progress', ours: 'yes', gitea: 'yes', forgejo: 'yes', gitlab: 'yes', github: 'yes' },
      { feature: 'Wiki', ours: 'planned', gitea: 'yes', forgejo: 'yes', gitlab: 'yes', github: 'yes' },
      { feature: 'Releases with files', ours: ['yes', 'Streamed uploads, download counts'], gitea: 'yes', forgejo: 'yes', gitlab: 'yes', github: 'yes' },
      { feature: 'Webhooks, notifications, email', ours: 'planned', gitea: 'yes', forgejo: 'yes', gitlab: 'yes', github: 'yes' },
      { feature: 'CI/CD', ours: ['planned', 'External CI through webhooks first'], gitea: ['yes', 'Gitea Actions'], forgejo: ['yes', 'Forgejo Actions'], gitlab: 'yes', github: 'yes' },
      { feature: 'Package registry', ours: ['no', 'Not a goal'], gitea: 'yes', forgejo: 'yes', gitlab: 'yes', github: 'yes' },
      { feature: 'Federation', ours: 'no', gitea: 'no', forgejo: ['partial', 'In progress'], gitlab: 'no', github: 'no' },
    ],
  },
  {
    title: 'Accounts and admin',
    rows: [
      { feature: 'Two-factor sign-in (TOTP)', ours: 'yes', gitea: 'yes', forgejo: 'yes', gitlab: 'yes', github: 'yes' },
      { feature: 'Sessions you can sign out remotely', ours: 'yes', gitea: 'check', forgejo: 'check', gitlab: 'yes', github: 'yes' },
      { feature: 'Organizations; teams', ours: 'yes', gitea: 'yes', forgejo: 'yes', gitlab: 'yes', github: 'yes' },
      { feature: 'Confidential issues', ours: 'yes', gitea: 'no', forgejo: 'no', gitlab: 'yes', github: ['partial', 'Security advisories'] },
      { feature: 'Snippets', ours: ['yes', 'Git-backed, clonable'], gitea: 'no', forgejo: 'no', gitlab: 'yes', github: ['yes', 'Gists'] },
      { feature: 'Organization and repo access tokens', ours: 'yes', gitea: 'no', forgejo: 'no', gitlab: 'yes', github: ['partial', 'Fine-grained tokens, apps'] },
      { feature: 'Subgroups (nested organizations)', ours: ['yes', 'Roles and teams reach down; rename and move with their repos'], gitea: 'no', forgejo: 'no', gitlab: 'yes', github: ['partial', 'Nested teams only'] },
      { feature: 'Sign in with GitHub, Google, LDAP', ours: 'planned', gitea: 'yes', forgejo: 'yes', gitlab: 'yes', github: 'no' },
      { feature: 'Branding: logo, theme from one colour, every colour', ours: 'yes', gitea: ['partial', 'Custom CSS files'], forgejo: ['partial', 'Custom CSS files'], gitlab: ['partial', 'Logo and messages'], github: 'no' },
    ],
  },
  {
    title: 'How it feels',
    rows: [
      { feature: 'Material 3 design, light and dark', ours: 'yes', gitea: ['partial', 'Fomantic UI; dark theme'], forgejo: ['partial', 'Fomantic UI; dark theme'], gitlab: ['partial', 'Pajamas; dark mode'], github: ['partial', 'Primer; dark mode'] },
      { feature: 'Phone layout with bottom navigation', ours: 'yes', gitea: 'partial', forgejo: 'partial', gitlab: 'partial', github: ['partial', 'And an app'] },
      { feature: 'Command palette (⌘K)', ours: ['yes', 'Files, branches, repos, pages'], gitea: 'check', forgejo: 'check', gitlab: 'yes', github: 'yes' },
      { feature: 'Languages', ours: ['planned', 'English now'], gitea: 'yes', forgejo: 'yes', gitlab: 'yes', github: 'partial' },
    ],
  },
]

const LOOK: Record<Mark, { icon: string, color?: string, label: string }> = {
  yes: { icon: mdiCheckCircle, color: 'success', label: 'Yes' },
  partial: { icon: mdiCircleHalfFull, color: 'warning', label: 'Partly' },
  planned: { icon: mdiClockOutline, color: 'info', label: 'Planned' },
  no: { icon: mdiMinus, label: 'No' },
  check: { icon: mdiHelpCircleOutline, label: 'Check' },
}
const mark = (cell: Cell) => Array.isArray(cell) ? cell[0] : cell
const note = (cell: Cell) => Array.isArray(cell) ? cell[1] : ''
const score = (key: typeof FORGES[number]['key']) => SECTIONS.flatMap(s => s.rows).filter(r => mark(r[key]) === 'yes').length
const total = SECTIONS.flatMap(s => s.rows).length
</script>

<template>
  <div class="page-container py-6 flex flex-col gap-6">
    <div class="flex flex-col gap-1">
      <h1 class="text-headline-medium">
        Compared with other forges
      </h1>
      <p class="text-body-large text-medium-emphasis max-w-[48rem]">
        As light as Gitea, with a UI people enjoy. Where things stand today: ours from the plan, theirs from what's well known.
        <b>Check</b> marks what to verify against their docs before this goes public.
      </p>
    </div>

    <div class="grid gap-3 grid-cols-2 md:grid-cols-5">
      <v-card v-for="f in FORGES" :key="f.key" variant="tonal" :color="f.key === 'ours' ? 'primary' : undefined" class="p-4">
        <div class="text-title-small">
          {{ f.name }}
        </div>
        <div class="text-headline-small">
          {{ score(f.key) }}<span class="text-body-medium text-medium-emphasis"> / {{ total }}</span>
        </div>
        <div class="text-body-small text-medium-emphasis">
          fully there
        </div>
      </v-card>
    </div>

    <div class="flex flex-wrap gap-4 text-body-small">
      <span v-for="(l, k) in LOOK" :key="k" class="flex items-center gap-1"><v-icon :icon="l.icon" :color="l.color" size="18" />{{ l.label }}</span>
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
  </div>
</template>

<style scoped>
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
.forge-table td {
  width: 14%;
}
@media (max-width: 599px) {
  .forge-table .feature {
    min-width: 9rem;
  }
}
</style>
