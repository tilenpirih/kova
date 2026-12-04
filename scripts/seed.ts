// pnpm seed [--reset]: demo data to test with. Users in different organizations and roles, repositories with history
// and branches, issues with labels, comments and board columns, and weeks of tracked time. It goes to NUXT_DATA_DIR,
// or ./data-demo (never ./data by default); then `pnpm dev:demo`. Every demo account's password is DEMO_PASSWORD.
//
//   mira   site admin
//   alice  owns acme            bob    acme member        carol  acme and globex member
//   dave   owns globex          frank  globex member      erin   no organization; collaborator on acme/website
//   gregor, hana  acme members      ivan, jana  globex members (ivan left: his account is turned off)
//
// Runs with plain node (Node 26 strips the types).
import type { DatabaseSync } from 'node:sqlite'
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { ACTIVITY_BACKFILL, WATCH_BACKFILL } from '../server/db/migrations.ts'
import { openDb } from '../server/utils/db.ts'
import { gitEnv } from '../server/utils/git.ts'
import { hashPassword } from '../server/utils/password.ts'

export const DEMO_PASSWORD = 'demo-password'

const dataDir = resolve(process.env.NUXT_DATA_DIR ?? './data-demo')
const dbFile = join(dataDir, 'app.db')

if (process.argv.includes('--reset') && existsSync(dataDir)) {
  // Snippets' repos go too (by id: new snippets would open the old ones), and the old database's backups: an upgrade
  // makes one only where there's none, so a stale one would stand in for the new database's.
  const backups = readdirSync(dataDir).filter(f => /^app\.db\.v\d+\.bak$/.test(f))
  for (const f of ['app.db', 'app.db-wal', 'app.db-shm', 'repos', 'uploads', 'snippets', ...backups])
    rmSync(join(dataDir, f), { recursive: true, force: true })
}
mkdirSync(dataDir, { recursive: true })
const db: DatabaseSync = openDb(dbFile)
if (db.prepare('SELECT 1 FROM users LIMIT 1').get()) {
  console.error(`${dbFile} already has users. Seed an empty one: pnpm seed --reset (wipes ${dataDir}), or NUXT_DATA_DIR=<other folder> pnpm seed`)
  process.exit(1)
}

// Deterministic "random", so every seed is the same.
let state = 42
function random() {
  state = (state + 0x6D2B79F5) | 0
  let t = Math.imul(state ^ (state >>> 15), 1 | state)
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296
}
const pick = <T>(list: T[]) => list[Math.floor(random() * list.length)]!
const iso = (d: Date) => d.toISOString().replace(/\.\d+Z$/, 'Z')
/** `days` ago at `hour`:00 UTC, skipping weekends back to Friday; never later than an hour ago. */
function daysAgo(days: number, hour = 9) {
  const d = new Date(Date.now() - days * 86_400_000)
  d.setUTCHours(hour, Math.floor(random() * 60), 0, 0)
  while (d.getUTCDay() === 0 || d.getUTCDay() === 6)
    d.setUTCDate(d.getUTCDate() - 1)
  return d.getTime() > Date.now() - 3_600_000 ? new Date(Date.now() - 3_600_000) : d
}

const run = (sql: string, ...params: (string | number | null)[]) => db.prepare(sql).run(...params)
const insert = (sql: string, ...params: (string | number | null)[]) => Number(run(sql, ...params).lastInsertRowid)

// Accounts.
const USERS = [
  { name: 'mira', fullName: 'Mira Novak', admin: true },
  { name: 'alice', fullName: 'Alice Kranjc' },
  { name: 'bob', fullName: 'Bob Zupan' },
  { name: 'carol', fullName: 'Carol Horvat' },
  { name: 'dave', fullName: 'Dave Kovač' },
  { name: 'erin', fullName: 'Erin Golob' },
  { name: 'frank', fullName: 'Frank Mlakar' },
  { name: 'gregor', fullName: 'Gregor Vidmar' },
  { name: 'hana', fullName: 'Hana Zorman' },
  { name: 'ivan', fullName: 'Ivan Kos' },
  { name: 'jana', fullName: 'Jana Turk' },
]
const hash = await hashPassword(DEMO_PASSWORD)
const userIds: Record<string, number> = {}
for (const u of USERS)
  userIds[u.name] = insert('INSERT INTO users (name, full_name, email, password_hash, is_admin, created_at) VALUES (?, ?, ?, ?, ?, ?)', u.name, u.fullName, `${u.name}@demo.test`, hash, u.admin ? 1 : 0, iso(daysAgo(60)))

const ORGS = [
  { name: 'acme', fullName: 'Acme Studio', description: 'Websites and apps for our clients', members: { alice: 'owner', bob: 'member', carol: 'member', gregor: 'member', hana: 'member' } },
  { name: 'globex', fullName: 'Globex Systems', description: 'The platform team: APIs and docs', members: { dave: 'owner', carol: 'member', frank: 'member', ivan: 'member', jana: 'member' } },
]
for (const org of ORGS) {
  userIds[org.name] = insert(`INSERT INTO users (kind, name, full_name, description, created_at) VALUES ('org', ?, ?, ?, ?)`, org.name, org.fullName, org.description, iso(daysAgo(55)))
  for (const [user, role] of Object.entries(org.members))
    run('INSERT INTO org_members (org_id, user_id, role) VALUES (?, ?, ?)', userIds[org.name]!, userIds[user]!, role)
}
// A subgroup: Acme's client sites (acme/clients), with a freelancer who's in it but not in Acme itself.
userIds['acme/clients'] = insert(`INSERT INTO users (kind, name, full_name, description, parent_id, created_at) VALUES ('org', 'acme/clients', 'Client sites', 'Sites we build and look after for our clients', ?, ?)`, userIds.acme!, iso(daysAgo(40)))
run('INSERT INTO org_members (org_id, user_id, role) VALUES (?, ?, \'member\')', userIds['acme/clients']!, userIds.frank!)
run(`INSERT INTO settings (key, value) VALUES ('name', 'Kova'), ('version', ?)`, String(Date.now()))

// Repositories, built commit by commit in a scratch work tree and cloned bare into place.
interface CommitSpec { author: string, days: number, message: string, files: Record<string, string> }
function git(cwd: string, args: string[], env: Record<string, string> = {}) {
  return execFileSync('git', args, { cwd, env: { ...gitEnv, ...env }, stdio: ['ignore', 'pipe', 'pipe'] }).toString()
}

function commitAll(work: string, c: CommitSpec) {
  for (const [path, content] of Object.entries(c.files)) {
    mkdirSync(dirname(join(work, path)), { recursive: true })
    writeFileSync(join(work, path), content)
  }
  const who = USERS.find(u => u.name === c.author)!
  const date = iso(daysAgo(c.days, 8 + Math.floor(random() * 9)))
  git(work, ['add', '-A'])
  git(work, ['commit', '-q', '-m', c.message], {
    GIT_AUTHOR_NAME: who.fullName,
    GIT_AUTHOR_EMAIL: `${who.name}@demo.test`,
    GIT_AUTHOR_DATE: date,
    GIT_COMMITTER_NAME: who.fullName,
    GIT_COMMITTER_EMAIL: `${who.name}@demo.test`,
    GIT_COMMITTER_DATE: date,
  })
}

interface RepoSpec {
  owner: string
  name: string
  description: string
  private: boolean
  commits: CommitSpec[]
  branches?: Record<string, CommitSpec[]>
  tags?: string[]
}

function createRepo(spec: RepoSpec) {
  const work = mkdtempSync(join(tmpdir(), 'seed-'))
  git(work, ['init', '-q', '-b', 'main'])
  for (const c of spec.commits)
    commitAll(work, c)
  for (const tag of spec.tags ?? [])
    git(work, ['tag', tag])
  for (const [branch, commits] of Object.entries(spec.branches ?? {})) {
    git(work, ['checkout', '-q', '-b', branch, 'main'])
    commits.forEach(c => commitAll(work, c))
  }
  git(work, ['checkout', '-q', 'main'])
  const dest = join(dataDir, 'repos', spec.owner, `${spec.name}.git`)
  mkdirSync(dirname(dest), { recursive: true })
  git(work, ['clone', '-q', '--bare', work, dest])
  rmSync(work, { recursive: true, force: true })
  const last = Math.min(...spec.commits.map(c => c.days))
  return insert('INSERT INTO repos (owner_id, name, description, private, created_at, pushed_at) VALUES (?, ?, ?, ?, ?, ?)', userIds[spec.owner]!, spec.name, spec.description, spec.private ? 1 : 0, iso(daysAgo(Math.max(...spec.commits.map(c => c.days)) + 1)), iso(daysAgo(last, 17)))
}

const md = (title: string, body: string) => `# ${title}\n\n${body}\n`
const REPOS: RepoSpec[] = [
  {
    owner: 'acme',
    name: 'website',
    description: 'The client\'s marketing site: Nuxt, Tailwind, a contact form',
    private: true,
    tags: ['v1.0.0'],
    commits: [
      { author: 'alice', days: 40, message: 'Start the site', files: { 'README.md': md('Acme website', 'The marketing site.\n\n```sh\npnpm install\npnpm dev\n```'), 'package.json': '{\n  "name": "acme-website",\n  "private": true,\n  "scripts": { "dev": "nuxt dev", "build": "nuxt build" }\n}\n' } },
      { author: 'bob', days: 36, message: 'Home page hero and navigation', files: { 'pages/index.vue': '<template>\n  <section class="hero">\n    <h1>We build what you need</h1>\n    <nuxt-link to="/contact">Talk to us</nuxt-link>\n  </section>\n</template>\n', 'components/NavBar.vue': '<template>\n  <nav class="nav">\n    <nuxt-link to="/">Home</nuxt-link>\n    <nuxt-link to="/work">Work</nuxt-link>\n    <nuxt-link to="/contact">Contact</nuxt-link>\n  </nav>\n</template>\n' } },
      { author: 'carol', days: 30, message: 'Contact form with validation', files: { 'pages/contact.vue': '<script setup lang="ts">\nconst form = reactive({ name: \'\', email: \'\', message: \'\' })\nconst sent = ref(false)\nasync function send() {\n  await $fetch(\'/api/contact\', { method: \'POST\', body: form })\n  sent.value = true\n}\n</script>\n\n<template>\n  <form @submit.prevent="send">\n    <input v-model="form.name" required placeholder="Name">\n    <input v-model="form.email" type="email" required placeholder="Email">\n    <textarea v-model="form.message" required />\n    <button>Send</button>\n    <p v-if="sent">Thanks, we\'ll be in touch.</p>\n  </form>\n</template>\n', 'server/api/contact.post.ts': 'export default defineEventHandler(async (event) => {\n  const body = await readBody(event)\n  console.log(\'contact\', body.email)\n  return { ok: true }\n})\n' } },
      { author: 'bob', days: 22, message: 'Case studies page', files: { 'pages/work.vue': '<template>\n  <main>\n    <h1>Our work</h1>\n    <article v-for="n in 6" :key="n">Case study {{ n }}</article>\n  </main>\n</template>\n' } },
      { author: 'alice', days: 14, message: 'Release 1.0: SEO meta, sitemap', files: { 'nuxt.config.ts': 'export default defineNuxtConfig({\n  app: { head: { title: \'Acme\' } },\n  modules: [\'@nuxtjs/sitemap\'],\n})\n' } },
      { author: 'carol', days: 6, message: 'Fix the form on Safari: no :has() fallback', files: { 'assets/form.css': 'form { display: grid; gap: 1rem; }\n@supports not selector(:has(*)) {\n  form input:invalid { outline: 2px solid red; }\n}\n' } },
      { author: 'bob', days: 2, message: 'Footer with the office address', files: { 'components/SiteFooter.vue': '<template>\n  <footer>\n    <p>Acme Studio · Trubarjeva 10, Ljubljana</p>\n  </footer>\n</template>\n' } },
    ],
    branches: {
      'feature/dark-mode': [{ author: 'carol', days: 3, message: 'Dark mode toggle (wip)', files: { 'components/ThemeToggle.vue': '<script setup>\nconst dark = useDark()\n</script>\n\n<template>\n  <button @click="dark = !dark">{{ dark ? \'Light\' : \'Dark\' }}</button>\n</template>\n' } }],
      'feature/blog': [
        { author: 'hana', days: 5, message: 'Blog list page', files: { 'pages/blog/index.vue': '<script setup lang="ts">\nconst { data: posts } = await useAsyncData(() => queryCollection(\'blog\').order(\'date\', \'DESC\').all())\n</script>\n\n<template>\n  <main>\n    <h1>Blog</h1>\n    <nuxt-link v-for="p in posts" :key="p.path" :to="p.path">{{ p.title }}</nuxt-link>\n  </main>\n</template>\n' } },
        { author: 'hana', days: 4, message: 'Blog post page with previous and next', files: { 'pages/blog/[slug].vue': '<script setup lang="ts">\nconst route = useRoute()\nconst { data: post } = await useAsyncData(() => queryCollection(\'blog\').path(route.path).first())\n</script>\n\n<template>\n  <article>\n    <h1>{{ post?.title }}</h1>\n    <ContentRenderer v-if="post" :value="post" />\n  </article>\n</template>\n' } },
      ],
    },
  },
  {
    owner: 'acme',
    name: 'mobile-app',
    description: 'Booking app for iOS and Android',
    private: true,
    commits: [
      { author: 'alice', days: 28, message: 'Initial app shell', files: { 'README.md': md('Acme booking app', 'Capacitor + Vue.'), 'src/App.vue': '<template>\n  <router-view />\n</template>\n' } },
      { author: 'carol', days: 18, message: 'Booking list screen', files: { 'src/views/Bookings.vue': '<script setup lang="ts">\nconst bookings = await fetch(\'/api/bookings\').then(r => r.json())\n</script>\n\n<template>\n  <ul>\n    <li v-for="b in bookings" :key="b.id">{{ b.title }}</li>\n  </ul>\n</template>\n' } },
      { author: 'bob', days: 4, message: 'Push notifications setup', files: { 'src/push.ts': 'export async function registerPush() {\n  // Firebase Cloud Messaging token, sent to the API\n}\n' } },
    ],
  },
  {
    owner: 'globex',
    name: 'api',
    description: 'Public REST API',
    private: true,
    tags: ['v2.3.0'],
    commits: [
      { author: 'dave', days: 45, message: 'API skeleton with health check', files: { 'README.md': md('Globex API', 'REST API. `GET /health` answers `ok`.'), 'src/server.ts': 'import { createServer } from \'node:http\'\n\ncreateServer((req, res) => {\n  if (req.url === \'/health\')\n    return res.end(\'ok\')\n  res.statusCode = 404\n  res.end()\n}).listen(8080)\n' } },
      { author: 'frank', days: 33, message: 'Customers endpoint', files: { 'src/routes/customers.ts': 'export async function listCustomers(page = 1) {\n  return db.query(\'SELECT * FROM customers ORDER BY id LIMIT 50 OFFSET $1\', [(page - 1) * 50])\n}\n' } },
      { author: 'carol', days: 20, message: 'Rate limiting per API key', files: { 'src/rateLimit.ts': 'const hits = new Map<string, number>()\n\nexport function allow(key: string, max = 100) {\n  const n = (hits.get(key) ?? 0) + 1\n  hits.set(key, n)\n  return n <= max\n}\n' } },
      { author: 'dave', days: 9, message: 'Invoices endpoint and tests', files: { 'src/routes/invoices.ts': 'export async function invoice(id: string) {\n  return db.one(\'SELECT * FROM invoices WHERE id = $1\', [id])\n}\n', 'test/invoices.test.ts': 'import { it } from \'node:test\'\n\nit(\'finds an invoice\', async () => {})\n' } },
      // eslint-disable-next-line no-template-curly-in-string -- the demo file holds a template literal
      { author: 'frank', days: 1, message: 'Pagination headers', files: { 'src/pagination.ts': 'export const linkHeader = (page: number, last: number) => `<?page=${page + 1}>; rel="next", <?page=${last}>; rel="last"`\n' } },
    ],
  },
  {
    owner: 'globex',
    name: 'docs',
    description: 'Public documentation for the Globex API',
    private: false,
    commits: [
      { author: 'dave', days: 25, message: 'Docs: getting started', files: { 'README.md': md('Globex docs', 'Start with [getting started](getting-started.md).'), 'getting-started.md': '# Getting started\n\n1. Ask for an API key.\n2. `curl -H "Authorization: Bearer $KEY" https://api.globex.test/customers`\n' } },
      { author: 'frank', days: 12, message: 'Docs: rate limits', files: { 'rate-limits.md': '# Rate limits\n\n100 requests a minute per key. Over that: `429`, with `Retry-After`.\n' } },
    ],
  },
  {
    owner: 'acme/clients',
    name: 'bistro-lipa',
    description: 'Bistro Lipa: menu, opening hours, table bookings',
    private: false,
    commits: [
      { author: 'frank', days: 26, message: 'Menu and opening hours', files: { 'README.md': md('Bistro Lipa', 'The bistro\'s site: today\'s menu, opening hours, bookings.'), 'pages/index.vue': '<template>\n  <main>\n    <h1>Bistro Lipa</h1>\n    <p>Open Tue–Sun, 11:00–22:00</p>\n  </main>\n</template>\n' } },
      { author: 'gregor', days: 8, message: 'Table bookings form', files: { 'pages/book.vue': '<template>\n  <form>\n    <input type="date" required>\n    <input type="number" min="1" max="12" value="2">\n    <button>Book a table</button>\n  </form>\n</template>\n' } },
    ],
  },
  {
    owner: 'acme/clients',
    name: 'dental-care',
    description: 'Dental Care Novak: appointments and the price list',
    private: true,
    commits: [
      { author: 'frank', days: 15, message: 'Price list page', files: { 'README.md': md('Dental Care Novak', 'Appointments online and the price list.'), 'pages/prices.vue': '<template>\n  <table>\n    <tr><td>Check-up</td><td>35 €</td></tr>\n    <tr><td>Cleaning</td><td>60 €</td></tr>\n  </table>\n</template>\n' } },
    ],
  },
  {
    owner: 'alice',
    name: 'dotfiles',
    description: 'My shell and editor setup',
    private: false,
    commits: [
      { author: 'alice', days: 50, message: 'zsh and git config', files: { 'README.md': md('dotfiles', 'Symlink with `./install.sh`.'), '.zshrc': 'export EDITOR=nvim\nalias g=git\n', '.gitconfig': '[pull]\n  rebase = true\n' } },
    ],
  },
  {
    owner: 'erin',
    name: 'sandbox',
    description: 'Trying things out',
    private: true,
    commits: [{ author: 'erin', days: 7, message: 'Hello', files: { 'README.md': md('sandbox', 'Private experiments.') } }],
  },
]
const repoIds: Record<string, number> = {}
for (const spec of REPOS)
  repoIds[`${spec.owner}/${spec.name}`] = createRepo(spec)

// This very project as a big, real repository to browse.
if (existsSync('.git')) {
  const dest = join(dataDir, 'repos', 'acme', 'kova.git')
  mkdirSync(dirname(dest), { recursive: true })
  execFileSync('git', ['clone', '-q', '--bare', '.', dest], { env: gitEnv })
  repoIds['acme/kova'] = insert('INSERT INTO repos (owner_id, name, description, private, created_at, pushed_at) VALUES (?, ?, ?, 0, ?, ?)', userIds.acme!, 'kova', 'Kova itself: browse real code and history', iso(daysAgo(10)), iso(daysAgo(0, 8)))
}

// acme/website's wiki: guides and decisions in folders, a markdown file a page (server/utils/wiki.ts).
{
  const work = mkdtempSync(join(tmpdir(), 'seed-wiki-'))
  git(work, ['init', '-q', '-b', 'main'])
  commitAll(work, { author: 'alice', days: 20, message: 'Start the wiki', files: {
    'Home.md': '# Acme website\n\nHow we build and run the client\'s site. Start with [[Guides/Local setup]], then [[Guides/Deploy]].\n\nDecisions we made and why: [[Decisions/Hosting]].\n',
    'Guides/Local-setup.md': '# Local setup\n\n```sh\npnpm install\npnpm dev\n```\n\nThe contact form needs `SMTP_URL` in `.env`; ask Alice for the staging one.\n',
    'Guides/Deploy.md': '# Deploy\n\nA push to `main` deploys to staging; a `v*` tag deploys to production.\n\nRoll back by tagging the previous release again.\n',
    'Decisions/Hosting.md': '# Hosting\n\nWe host on one small VM with Docker: the site, its API and Kova itself. Cheap, and backups are one folder.\n',
  } })
  commitAll(work, { author: 'carol', days: 6, message: 'Safari notes', files: { 'Guides/Browser-support.md': '# Browser support\n\nThe last two versions of each, and Safari 16 (no `:has()`: see the form fallback in `assets/form.css`).\n' } })
  git(work, ['clone', '-q', '--bare', work, join(dataDir, 'repos', 'acme', 'website.wiki.git')])
  rmSync(work, { recursive: true, force: true })
}

// erin may push to acme/website without being in acme.
run('INSERT INTO collaborators (repo_id, user_id, role) VALUES (?, ?, \'write\')', repoIds['acme/website']!, userIds.erin!)

// Issues, labels, the board, and tracked time.
const LABELS = [
  ['bug', '#d73a4a', 'Something isn\'t working'],
  ['feature', '#0e8a16', 'Something new'],
  ['enhancement', '#a2eeef', 'Better at what it does'],
  ['documentation', '#0075ca', 'Docs and comments'],
  ['question', '#d876e3', 'Needs an answer'],
  ['priority', '#e99695', 'Do it first'],
  ['design', '#fbca04', 'Looks and feel'],
] as const
const COLUMNS = ['Backlog', 'To do', 'In progress', 'Review', 'Done']

interface IssueSpec {
  title: string
  body?: string
  author: string
  days: number
  labels?: string[]
  assignees?: string[]
  /** Board column 0–3 while open; closed ones are done. */
  column?: number
  closed?: boolean
  estimate?: number
  comments?: [string, string][]
  /** [who, days ago, minutes, note]. */
  time?: [string, number, number, string?][]
}

const ISSUES: Record<string, IssueSpec[]> = {
  'acme/website': [
    { title: 'Contact form doesn\'t submit on Safari 16', body: 'Steps:\n1. Open /contact in Safari 16\n2. Fill the form\n3. Nothing happens, no error\n\nWorks in Chrome and Firefox.', author: 'alice', days: 9, labels: ['bug', 'priority'], assignees: ['carol'], closed: true, estimate: 240, comments: [['carol', 'It\'s the `:has()` selector in the validation styles. Fallback coming.'], ['alice', 'Confirmed fixed on the client\'s iPad, thanks!']], time: [['carol', 8, 95, 'Reproduced on BrowserStack'], ['carol', 7, 150, 'Fallback without :has()'], ['alice', 6, 20, 'Tested with the client']] },
    { title: 'Dark mode', body: 'The client wants a dark theme that follows the system setting, with a toggle in the header.\n\nSee the design in Figma.', author: 'alice', days: 12, labels: ['feature', 'design'], assignees: ['carol', 'hana'], column: 2, estimate: 480, comments: [['bob', 'Use `useDark()` from VueUse, it handles the system setting.'], ['carol', 'Started on `feature/dark-mode`.']], time: [['carol', 3, 180, 'Toggle and colour tokens'], ['carol', 2, 120, 'Images and logo in dark']] },
    { title: 'Case study pages need real content', body: 'Six placeholders on /work. Waiting for texts and photos from the client.', author: 'bob', days: 20, labels: ['enhancement'], assignees: ['bob', 'hana'], column: 1, estimate: 360, time: [['bob', 15, 60, 'Template for a case study']] },
    { title: 'Lighthouse performance under 80 on mobile', body: 'Hero image is 2 MB. Serve AVIF/WebP and lazy-load the rest.', author: 'alice', days: 5, labels: ['enhancement', 'priority'], assignees: ['bob', 'gregor'], column: 3, estimate: 180, time: [['bob', 4, 90, 'Image pipeline with @nuxt/image'], ['bob', 1, 45, 'Preload the hero font']] },
    { title: 'Cookie banner', body: 'Only analytics needs consent. Keep it small.', author: 'alice', days: 18, labels: ['feature'], column: 0, estimate: 120 },
    { title: 'Typo on the about page', author: 'erin', days: 3, labels: ['bug'], assignees: ['erin'], closed: true, time: [['erin', 3, 10, '']] },
    { title: 'Add the new office address to the footer', author: 'alice', days: 4, labels: ['enhancement'], assignees: ['bob'], closed: true, time: [['bob', 2, 25, 'Footer component']] },
    { title: 'Which analytics: Plausible or Matomo?', body: 'Both self-hostable. Plausible needs no cookie banner.', author: 'bob', days: 11, labels: ['question'], column: 0, comments: [['alice', 'Plausible. The client hates banners.'], ['carol', '+1 for Plausible']] },
    { title: 'Sitemap misses the case study pages', author: 'carol', days: 2, labels: ['bug'], assignees: ['alice'], column: 1, estimate: 60 },
  ],
  'acme/mobile-app': [
    { title: 'Push notifications on Android 14', body: 'Permission prompt never shows on Android 14.', author: 'bob', days: 6, labels: ['bug', 'priority'], assignees: ['bob', 'hana'], column: 2, estimate: 300, time: [['bob', 5, 120, 'Debugging permissions'], ['bob', 4, 200, 'POST_NOTIFICATIONS at runtime']] },
    { title: 'Offline list of bookings', author: 'alice', days: 15, labels: ['feature'], assignees: ['carol', 'gregor'], column: 1, estimate: 600, time: [['carol', 10, 60, 'IndexedDB spike']] },
    { title: 'App icon in the new brand colours', author: 'alice', days: 8, labels: ['design'], closed: true, assignees: ['carol'], time: [['carol', 7, 40, '']] },
  ],
  'globex/api': [
    { title: 'Rate limiter leaks memory', body: 'The `hits` map never forgets a key. After a week the process is at 2 GB.', author: 'dave', days: 10, labels: ['bug', 'priority'], assignees: ['carol', 'dave'], column: 3, estimate: 180, comments: [['carol', 'Windows that reset, and prune finished ones. PR soon.']], time: [['carol', 9, 75, 'Heap snapshot'], ['carol', 8, 110, 'Fixed windows with pruning']] },
    { title: 'Pagination: Link headers', author: 'frank', days: 4, labels: ['feature'], assignees: ['frank'], closed: true, estimate: 120, time: [['frank', 2, 95, 'Link header + tests']] },
    { title: 'OpenAPI spec for v2', body: 'Generate it from the route definitions.', author: 'dave', days: 16, labels: ['documentation', 'feature'], assignees: ['frank', 'ivan', 'jana'], column: 2, estimate: 720, time: [['frank', 14, 180, 'Tooling research'], ['frank', 12, 240, 'First draft'], ['frank', 6, 150, 'Customers and invoices']] },
    { title: 'Invoices: PDF download', author: 'dave', days: 8, labels: ['feature'], column: 0, estimate: 480 },
    { title: 'Customers search is slow', body: '`ILIKE \'%term%\'` on 2M rows. Trigram index?', author: 'frank', days: 3, labels: ['enhancement'], assignees: ['dave', 'jana'], column: 1, estimate: 240, time: [['dave', 1, 60, 'EXPLAIN ANALYZE']] },
  ],
  'globex/docs': [
    { title: 'Document the rate limit headers', author: 'dave', days: 12, labels: ['documentation'], assignees: ['frank'], closed: true, time: [['frank', 11, 45, '']] },
    { title: 'Code samples in Python', author: 'carol', days: 5, labels: ['documentation', 'enhancement'], column: 0 },
  ],
  'acme/kova': [
    { title: 'Email notifications', body: 'Assigned, mentioned, commented. SMTP settings in the admin.', author: 'alice', days: 2, labels: ['feature'], assignees: ['alice'], column: 1, estimate: 480 },
    { title: 'Pull requests', author: 'bob', days: 2, labels: ['feature', 'priority'], column: 0, estimate: 2400 },
  ],
}

// More work to fill the boards and the reports: realistic titles, one to three people each, open and done.
const MORE: Record<string, { members: string[], titles: string[] }> = {
  'acme/website': {
    members: ['alice', 'bob', 'carol', 'gregor', 'hana'],
    titles: ['Newsletter sign-up in the footer', 'Blog: list and post pages', 'Team page with photos', 'Contact form spam protection', '404 page in the brand style', 'Open Graph images per page', 'Fonts load late on 3G', 'Cookie-free analytics', 'Careers page', 'Accessibility audit fixes', 'Pricing table on mobile', 'Redirects from the old site'],
  },
  'acme/mobile-app': {
    members: ['alice', 'bob', 'carol', 'gregor', 'hana'],
    titles: ['Sign in with Apple', 'Booking reminders', 'Pull to refresh', 'Dark mode', 'Crash on rotating the calendar', 'Cancel a booking', 'Deep links from emails', 'Release 1.2 to the stores'],
  },
  'globex/api': {
    members: ['dave', 'carol', 'frank', 'ivan', 'jana'],
    titles: ['Webhooks for new invoices', 'API keys: rotate without downtime', 'Audit log endpoint', 'Bulk import customers from CSV', 'Postgres 18 upgrade', 'Slow query on /orders', 'Idempotency keys for POST', 'Health check includes the database', 'Remove the v1 endpoints'],
  },
  'globex/docs': {
    members: ['dave', 'frank', 'ivan', 'jana'],
    titles: ['Webhooks guide', 'Changelog page', 'Error codes reference', 'Postman collection'],
  },
}
const LABEL_NAMES = LABELS.map(([name]) => name)
for (const [repo, { members, titles }] of Object.entries(MORE)) {
  for (const title of titles) {
    const days = 5 + Math.floor(random() * 80)
    const closed = random() < 0.4
    const team = [...members].sort(() => random() - 0.5).slice(0, 1 + Math.floor(random() * (random() < 0.4 ? 3 : 1)))
    ISSUES[repo]!.push({
      title,
      author: pick(members),
      days,
      labels: [...new Set([pick(LABEL_NAMES), ...(random() < 0.3 ? [pick(LABEL_NAMES)] : [])])],
      assignees: random() < 0.85 ? team : [],
      closed,
      column: Math.floor(random() * 4),
      estimate: random() < 0.8 ? (4 + Math.floor(random() * 36)) * 60 : undefined,
    })
  }
}

for (const [repo, issues] of Object.entries(ISSUES)) {
  const repoId = repoIds[repo]
  if (!repoId)
    continue
  const labelIds = Object.fromEntries(LABELS.map(([name, color, description]) => [name, insert('INSERT INTO labels (repo_id, name, color, description) VALUES (?, ?, ?, ?)', repoId, name, color, description)]))
  const columnIds = COLUMNS.map((name, i) => insert('INSERT INTO board_columns (repo_id, name, position) VALUES (?, ?, ?)', repoId, name, i))
  issues.forEach((spec, i) => {
    const created = daysAgo(spec.days, 9)
    const closed = spec.closed ? daysAgo(Math.max(0, spec.days - 3), 16) : null
    const issueId = insert(
      `INSERT INTO issues (repo_id, number, title, body, author_id, column_id, position, estimate_minutes, closed_at, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      repoId,
      i + 1,
      spec.title,
      spec.body ?? '',
      userIds[spec.author]!,
      spec.closed ? columnIds.at(-1)! : columnIds[spec.column ?? 0]!,
      i,
      spec.estimate ?? null,
      closed ? iso(closed) : null,
      iso(created),
      iso(closed ?? created),
    )
    for (const person of spec.assignees ?? [])
      run('INSERT INTO issue_assignees (issue_id, user_id) VALUES (?, ?)', issueId, userIds[person]!)
    for (const label of spec.labels ?? [])
      run('INSERT INTO issue_labels (issue_id, label_id) VALUES (?, ?)', issueId, labelIds[label]!)
    spec.comments?.forEach(([author, body], j) =>
      run('INSERT INTO comments (issue_id, author_id, body, created_at) VALUES (?, ?, ?, ?)', issueId, userIds[author]!, body, iso(new Date(created.getTime() + (j + 1) * 3_600_000 * 5))))
    if (closed)
      run(`INSERT INTO comments (issue_id, author_id, body, kind, created_at) VALUES (?, ?, '', 'closed', ?)`, issueId, userIds[spec.assignees?.[0] ?? spec.author]!, iso(closed))
    for (const [who, days, minutes, note] of spec.time ?? [])
      run('INSERT INTO time_entries (issue_id, user_id, started_at, seconds, note) VALUES (?, ?, ?, ?, ?)', issueId, userIds[who]!, iso(daysAgo(days, 8 + Math.floor(random() * 6))), minutes * 60, note ?? '')
  })
}

// Three months of everyday work on top, so "last month" is a full one: on most working days each person logs one to
// three stretches on the issues they're on (open ones, or ones closed after that day).
const theirs = db.prepare(`SELECT ia.user_id AS userId, i.id, i.created_at AS createdAt, i.closed_at AS closedAt, i.estimate_minutes AS estimate
  FROM issue_assignees ia JOIN issues i ON i.id = ia.issue_id`).all() as { userId: number, id: number, createdAt: string, closedAt: string | null, estimate: number | null }[]
// Minutes on each issue so far: work stops at about twice the estimate (or 30 h without one), as it would.
const spent = new Map<number, number>()
const people = [...new Set(theirs.map(t => t.userId))]
const NOTES = ['', 'Review', 'Pairing', 'Fixes after review', 'Investigation', 'Tests', 'Call with the client', 'Refactoring', 'Docs']
// Oldest day first, so issues fill up the way work does.
for (let day = 92; day >= 1; day--) {
  for (const userId of people) {
    // Meetings, other projects, days off.
    if (random() < 0.35)
      continue
    const when = daysAgo(day, 8)
    const candidates = theirs.filter(t => t.userId === userId && Date.parse(t.createdAt) <= when.getTime() && (!t.closedAt || Date.parse(t.closedAt) >= when.getTime())
      && (spent.get(t.id) ?? 0) < (t.estimate ? t.estimate * 2 : 30 * 60))
    for (let n = 1 + Math.floor(random() * 3); n > 0 && candidates.length; n--) {
      const issue = pick(candidates)
      const minutes = 30 + Math.floor(random() * 11) * 15
      spent.set(issue.id, (spent.get(issue.id) ?? 0) + minutes)
      run('INSERT INTO time_entries (issue_id, user_id, started_at, seconds, note) VALUES (?, ?, ?, ?, ?)', issue.id, userId, iso(daysAgo(day, 8 + Math.floor(random() * 8))), minutes * 60, pick(NOTES))
    }
  }
}
// Three years of issues on acme/kova, most closed long ago: the board, lists and filters as a project's grow.
// After the tracked time above, which they'd otherwise soak up.
const kovaId = repoIds['acme/kova']
if (kovaId) {
  const verbs = ['Fix', 'Add', 'Speed up', 'Remove', 'Rework', 'Test', 'Document', 'Polish']
  const things = ['the file tree', 'blame', 'the board', 'webhooks', 'SSH keys', 'the diff view', 'code search', 'mirrors', 'releases', 'the time report', 'notifications', 'merge checks', 'avatars', 'the clone menu', 'branch protection', 'the commit log']
  const where = ['on phones', 'for big repos', 'in dark mode', 'after a force-push', 'with long names', 'for private repos', 'in Safari', '']
  const team = ['alice', 'bob', 'carol', 'gregor', 'hana']
  const labels = db.prepare('SELECT id FROM labels WHERE repo_id = ?').all(kovaId) as { id: number }[]
  const columns = db.prepare('SELECT id FROM board_columns WHERE repo_id = ? ORDER BY position').all(kovaId) as { id: number }[]
  db.exec('BEGIN')
  for (let n = 3; n <= 2402; n++) {
    const created = daysAgo(1100 - Math.floor((n / 2402) * 1095), 9)
    // Old ones are nearly all done; the last few months' still open.
    const done = new Date(created.getTime() + (1 + random() * 20) * 86_400_000)
    const closed = random() < (n < 2200 ? 0.97 : 0.4) && done.getTime() < Date.now() ? done : null
    const id = insert(
      `INSERT INTO issues (repo_id, number, title, body, author_id, column_id, position, closed_at, created_at, updated_at) VALUES (?, ?, ?, '', ?, ?, ?, ?, ?, ?)`,
      kovaId,
      n,
      `${pick(verbs)} ${pick(things)} ${pick(where)}`.trim(),
      userIds[pick(team)]!,
      closed ? columns.at(-1)!.id : columns[pick([0, 0, 0, 1, 1, 2, 3])]!.id,
      n,
      closed ? iso(closed) : null,
      iso(created),
      iso(closed ?? created),
    )
    run('INSERT INTO issue_labels (issue_id, label_id) VALUES (?, ?)', id, pick(labels).id)
    if (random() < 0.7)
      run('INSERT INTO issue_assignees (issue_id, user_id) VALUES (?, ?)', id, userIds[pick(team)]!)
  }
  db.exec('COMMIT')
}

// Pull requests on acme/website: one approved and ready, a draft, and one merged weeks ago (its branch deleted, as
// usually after a merge; refs/pull/<n>/head keeps it). main takes changes only through them, with one approval.
const websiteId = repoIds['acme/website']!
const websiteDir = join(dataDir, 'repos', 'acme', 'website.git')
const rev = (spec: string) => git(websiteDir, ['rev-parse', spec]).trim()
interface PullSpec { title: string, body: string, author: string, days: number, head: string, sha: string, draft?: boolean, merged?: { base: string, sha: string, by: string, days: number }, thread?: [string, string, string?][] }
function pullRequest(spec: PullSpec) {
  const number = (db.prepare('SELECT max(number) + 1 AS n FROM issues WHERE repo_id = ?').get(websiteId) as { n: number }).n
  const created = daysAgo(spec.days, 10)
  const closed = spec.merged ? iso(daysAgo(spec.merged.days, 15)) : null
  const issueId = insert('INSERT INTO issues (repo_id, number, title, body, author_id, closed_at, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)', websiteId, number, spec.title, spec.body, userIds[spec.author]!, closed, iso(created), closed ?? iso(created))
  run('INSERT INTO pull_requests (issue_id, head, base, draft, head_sha, merge_base, merge_sha, merged_at, merged_by) VALUES (?, ?, \'main\', ?, ?, ?, ?, ?, ?)', issueId, spec.head, spec.draft ? 1 : 0, spec.merged ? spec.sha : null, spec.merged?.base ?? null, spec.merged?.sha ?? null, closed, spec.merged ? userIds[spec.merged.by]! : null)
  spec.thread?.forEach(([author, body, kind], j) =>
    run('INSERT INTO comments (issue_id, author_id, body, kind, created_at) VALUES (?, ?, ?, ?, ?)', issueId, userIds[author]!, body, kind ?? 'comment', iso(new Date(created.getTime() + (j + 1) * 3_600_000 * 4))))
  if (spec.merged)
    run('INSERT INTO comments (issue_id, author_id, body, kind, created_at) VALUES (?, ?, \'merge\', \'merged\', ?)', issueId, userIds[spec.merged.by]!, closed)
  git(websiteDir, ['update-ref', `refs/pull/${number}/head`, spec.sha])
}
const caseStudies = git(websiteDir, ['log', '--format=%H', '--grep=^Case studies page$', 'main']).trim()
pullRequest({
  title: 'Case studies page',
  body: 'Six placeholders for now; the real ones come with #3.',
  author: 'bob',
  days: 23,
  head: 'feature/case-studies',
  sha: caseStudies,
  merged: { base: rev(`${caseStudies}^`), sha: caseStudies, by: 'alice', days: 22 },
  thread: [['alice', 'Looks good.', 'approved']],
})
pullRequest({
  title: 'Dark mode toggle',
  body: 'A toggle in the header that follows the system setting until you pick.\n\nPart of the dark mode work.',
  author: 'carol',
  days: 3,
  head: 'feature/dark-mode',
  sha: rev('feature/dark-mode'),
  thread: [['bob', 'Could it remember the choice in a cookie, so the first paint is right?'], ['carol', 'Good idea, next commit.'], ['gregor', 'Works on Safari too.', 'approved']],
})
pullRequest({
  title: 'Blog: list and post pages',
  body: 'Uses Nuxt Content. Still missing: pagination, RSS.',
  author: 'hana',
  days: 4,
  head: 'feature/blog',
  sha: rev('feature/blog'),
  draft: true,
})
run('INSERT INTO protected_branches (repo_id, pattern, push_level, merge_level, required_approvals, required_checks) VALUES (?, \'main\', \'none\', \'write\', 1, \'["ci/test"]\')', websiteId)

// An outside CI's checks (the status API): green on the dark mode branch, red on the blog draft.
const CHECKS: [string, string, string, string][] = [
  ['feature/dark-mode', 'ci/build', 'success', 'Built in 1m 12s'],
  ['feature/dark-mode', 'ci/test', 'success', '48 tests passed'],
  ['feature/dark-mode', 'lint', 'success', 'No problems'],
  ['feature/blog', 'ci/build', 'success', 'Built in 1m 30s'],
  ['feature/blog', 'ci/test', 'failure', '2 of 51 tests failed'],
  ['main', 'ci/build', 'success', 'Built in 1m 08s'],
  ['main', 'ci/test', 'success', '46 tests passed'],
]
for (const [ref, context, state, description] of CHECKS)
  run('INSERT INTO commit_statuses (repo_id, sha, context, state, description, target_url, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)', websiteId, rev(ref), context, state, description, `https://ci.demo.test/acme/website/${context}`, iso(daysAgo(2, 11)), iso(daysAgo(2, 11)))

// A review thread on a line of the dark mode toggle.
const darkPull = (db.prepare(`SELECT i.id FROM issues i JOIN pull_requests p ON p.issue_id = i.id WHERE p.head = 'feature/dark-mode'`).get() as { id: number }).id
run(`INSERT INTO comments (issue_id, author_id, body, path, line, side, commit_sha, created_at) VALUES (?, ?, ?, 'components/ThemeToggle.vue', 6, 'additions', ?, ?)`, darkPull, userIds.hana!, 'The label flips between Light and Dark: an `aria-label` for screen readers?', rev('feature/dark-mode'), iso(daysAgo(2, 12)))
run(`INSERT INTO comments (issue_id, author_id, body, path, line, side, commit_sha, created_at) VALUES (?, ?, ?, 'components/ThemeToggle.vue', 6, 'additions', ?, ?)`, darkPull, userIds.carol!, 'Good catch, and `aria-pressed` with it.', rev('feature/dark-mode'), iso(daysAgo(2, 14)))

// Milestones with their issues (pull requests share titles with issues: only issues), one done and closed.
const dueIn = (days: number) => new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10)
const MILESTONES: [string, string, string, string | null, string | null, string[]][] = [
  ['acme/website', 'v1.0 launch', 'The site goes live.', dueIn(-15), iso(daysAgo(14, 16)), ['Contact form doesn\'t submit on Safari 16', 'Typo on the about page', 'Add the new office address to the footer']],
  ['acme/website', 'v1.1: dark mode and blog', 'What the client asked for after the launch.', dueIn(12), null, ['Dark mode', 'Blog: list and post pages', 'Lighthouse performance under 80 on mobile', 'Sitemap misses the case study pages', 'Fonts load late on 3G']],
  ['acme/website', 'Launch content', 'Texts and photos from the client.', dueIn(30), null, ['Case study pages need real content', 'Team page with photos', 'Careers page', 'Cookie banner']],
  ['globex/api', 'v2.4', 'OpenAPI, invoices and the rate limiter fix.', dueIn(20), null, ['OpenAPI spec for v2', 'Rate limiter leaks memory', 'Pagination: Link headers', 'Invoices: PDF download']],
]
for (const [repo, title, description, due, closed, issues] of MILESTONES) {
  const id = insert('INSERT INTO milestones (repo_id, title, description, due_on, closed_at) VALUES (?, ?, ?, ?, ?)', repoIds[repo]!, title, description, due, closed)
  for (const issue of issues)
    run('UPDATE issues SET milestone_id = ? WHERE repo_id = ? AND title = ? AND id NOT IN (SELECT issue_id FROM pull_requests)', id, repoIds[repo]!, issue)
}

// Releases on the seeded tags.
run('INSERT INTO releases (repo_id, tag, title, body, author_id, created_at) VALUES (?, ?, ?, ?, ?, ?)', websiteId, 'v1.0.0', '1.0: the new site is live', '## What\'s in it\n\n- Home page with the new hero and navigation\n- Contact form with validation (works on Safari 16 too)\n- Case studies page\n- SEO meta and a sitemap\n\nThanks @bob, @carol and @hana!', userIds.alice!, iso(daysAgo(14, 15)))
run('INSERT INTO releases (repo_id, tag, title, body, author_id, created_at) VALUES (?, ?, ?, ?, ?, ?)', repoIds['globex/api']!, 'v2.3.0', '2.3: rate limits and invoices', '- Rate limiting per API key: 100 requests a minute, `429` with `Retry-After`\n- `GET /invoices/:id`\n\n```sh\ncurl -H "Authorization: Bearer $KEY" https://api.globex.test/invoices/42\n```', userIds.dave!, iso(daysAgo(9, 16)))

// bob's stopwatch is running: the header shows it when signed in as bob.
const darkMode = db.prepare(`SELECT i.id FROM issues i WHERE i.repo_id = ? AND i.title = 'Lighthouse performance under 80 on mobile'`).get(repoIds['acme/website']!) as { id: number }
run('INSERT INTO time_entries (issue_id, user_id, started_at) VALUES (?, ?, ?)', darkMode.id, userIds.bob!, iso(new Date(Date.now() - 40 * 60_000)))

// Site administration → Users: ivan left (his account is off, his work stays) and a new hire's invite is waiting.
run('UPDATE users SET disabled_at = ? WHERE id = ?', iso(daysAgo(6)), userIds.ivan!)
run(`INSERT INTO user_links (kind, token_hash, email, created_by, expires_at) VALUES ('invite', ?, 'new.hire@demo.test', ?, ?)`, 'seed-invite-no-token', userIds.mira!, iso(new Date(Date.now() + 5 * 86_400_000)))

// Who watches what, and the activity feed, from what's here now (as the migrations do for a database with data).
db.exec(WATCH_BACKFILL)
db.exec(ACTIVITY_BACKFILL)

const count = (table: string) => (db.prepare(`SELECT count(*) AS n FROM ${table}`).get() as { n: number }).n
console.log(`Seeded ${dataDir}: ${count('users')} users and organizations, ${count('repos')} repositories, ${count('issues')} issues, ${count('time_entries')} time entries.`)
console.log(`Sign in as mira (admin), or ${USERS.slice(1).filter(u => u.name !== 'ivan').map(u => u.name).join(', ')}, with the password "${DEMO_PASSWORD}". Then: pnpm dev:demo`)
