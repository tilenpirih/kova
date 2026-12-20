// The whole Kova tour (env.sh record): sign in, code, history, issues, the board, a pull request reviewed and merged,
// editing in the browser, git and LFS from a terminal, CI on a runner, time tracking, notifications, settings, site
// administration, what's new, phones. The CI runs for real: act_runner in Docker (DOCKER below).
// Recorded on the seed's demo data (scripts/seed.ts). Run a part with FROM=<scene> TO=<scene> (RESUME=1 keeps the
// clips before FROM), against a server in the state that scene expects (env.sh save / load).
import { Buffer } from 'node:buffer'
import { execFileSync, spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { dirname, join } from 'node:path'
import { request } from 'playwright-core'
import { BASE, card, chapter, finish, launch, OUT, overlay, scene, setScene, sleep, terminalPage } from './lib.mjs'

const STATE = `${OUT}state/`
mkdirSync(STATE, { recursive: true })
const PASSWORD = 'demo-password'
const state = user => `${STATE}${user}.json`

/** Signs in through the API before the recording (no login page in every scene). */
function signIn(user) {
  return async page => {
    const r = await page.request.post(`${BASE}/api/auth/login`, { data: { login: user, password: PASSWORD } })
    if (!r.ok())
      throw new Error(`sign-in ${user}: ${r.status()}`)
  }
}
// Facts later scenes need (the issue made in one, say), kept with the sessions so a resumed run has them.
const FACTS = `${STATE}facts.json`
const facts = existsSync(FACTS) ? JSON.parse(readFileSync(FACTS, 'utf8')) : {}
const saveFacts = () => writeFileSync(FACTS, JSON.stringify(facts, null, 2))
const WORK = new URL('./.work/', import.meta.url).pathname
const NAMES = { alice: 'Alice Kranjc', bob: 'Bob Zupan', carol: 'Carol Horvat' }

/** A commit onto a branch of a repo on disk, from outside Kova: fetch runs no hooks, so it makes no events or CI runs. */
function commitInto(repo, { branch = 'main', from = 'origin/main', files, message, who }) {
  const bare = `${WORK}data/repos/${repo}.git`
  const dir = `${OUT}commit/`
  const env = { ...process.env, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1', GIT_AUTHOR_NAME: NAMES[who], GIT_AUTHOR_EMAIL: `${who}@demo.test`, GIT_COMMITTER_NAME: NAMES[who], GIT_COMMITTER_EMAIL: `${who}@demo.test` }
  rmSync(dir, { recursive: true, force: true })
  execFileSync('git', ['clone', '-q', bare, dir], { env })
  execFileSync('git', ['checkout', '-q', '-B', branch, from], { cwd: dir, env })
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(dirname(`${dir}${path}`), { recursive: true })
    writeFileSync(`${dir}${path}`, text)
  }
  execFileSync('git', ['add', '-A'], { cwd: dir, env })
  execFileSync('git', ['commit', '-qm', message], { cwd: dir, env })
  execFileSync('git', ['-C', bare, 'fetch', '-q', dir, `HEAD:refs/heads/${branch}`], { env })
  rmSync(dir, { recursive: true, force: true })
}

// ─── the world around Kova: an outside CI and a chat channel, both on :3098 ───

// Discord-format webhook messages as they arrive, for the chat scene.
const CHAT = `${STATE}chat.json`
const chat = existsSync(CHAT) ? JSON.parse(readFileSync(CHAT, 'utf8')) : []
const HOOKS = 'http://127.0.0.1:3098'
function status(repo, sha, state, context, description) {
  return fetch(`${BASE}/api/repos/${repo}/statuses/${sha}`, {
    method: 'POST',
    headers: { 'authorization': `Bearer ${facts.ciToken}`, 'content-type': 'application/json' },
    body: JSON.stringify({ state, context, description, target_url: `https://ci.demo.test/${repo}/${sha.slice(0, 7)}` }),
  }).then(r => r.ok || console.error(`status ${context}: ${r.status}`))
}
const receiver = createServer(async (req, res) => {
  let body = ''
  for await (const part of req)
    body += part
  res.setHeader('content-type', 'application/json')
  res.end('{"ok":true}')
  const event = req.headers['x-github-event']
  const payload = JSON.parse(body || '{}')
  if (req.url === '/discord' && event !== 'ping') {
    chat.push({ at: Date.now(), event, content: payload.content })
    writeFileSync(CHAT, JSON.stringify(chat, null, 1))
  }
  // The CI: a push to a branch gets its checks, pending at once and green a few seconds later.
  if (req.url === '/ci' && event === 'push' && payload.after && !/^0+$/.test(payload.after)) {
    const repo = payload.repository.full_name
    const checks = [['ci/build', 'Built in 1m 04s'], ['ci/test', '48 tests passed'], ['lint', 'No problems']]
    for (const [context] of checks)
      await status(repo, payload.after, 'pending', context, 'Running…')
    await sleep(3500)
    for (const [context, description] of checks)
      await status(repo, payload.after, 'success', context, description)
  }
})
receiver.listen(3098, '127.0.0.1')

// ─── CI: acme/mobile-app's workflow, and a runner for it ───

// What the app's CI runs: real tests (node --test, split in two by the matrix) and a bundle step that uses a secret.
const CI_FILES = {
  '.github/workflows/ci.yml': `name: CI
on:
  push:
    branches: [main]
  pull_request:
  workflow_dispatch:
    inputs:
      channel:
        description: The store track it goes to
        default: beta

jobs:
  test:
    runs-on: ubuntu-latest
    strategy:
      matrix:
        shard: [1, 2]
    steps:
      - name: Check out
        uses: actions/checkout@v4
      - name: Unit tests
        run: node --test --test-shard=\${{ matrix.shard }}/2 'test/*.test.ts'

  build:
    needs: test
    runs-on: ubuntu-latest
    steps:
      - name: Check out
        uses: actions/checkout@v4
      - name: Bundle
        run: node scripts/bundle.mjs \${{ inputs.channel || 'nightly' }}
        env:
          API_URL: \${{ vars.API_URL }}
          STORE_TOKEN: \${{ secrets.STORE_TOKEN }}
`,
  'src/slots.ts': `/** Free slots between opening and closing, without the booked ones. Times in minutes after midnight. */
export function freeSlots(open: number, close: number, booked: number[], length = 30): number[] {
  const taken = new Set(booked)
  const slots: number[] = []
  for (let t = open; t + length <= close; t += length) {
    if (!taken.has(t))
      slots.push(t)
  }
  return slots
}

export const clock = (minutes: number) => \`\${String(Math.floor(minutes / 60)).padStart(2, '0')}:\${String(minutes % 60).padStart(2, '0')}\`
`,
  'test/slots.test.ts': `import assert from 'node:assert/strict'
import { test } from 'node:test'
import { freeSlots } from '../src/slots.ts'

test('a free morning is all slots', () => assert.deepEqual(freeSlots(540, 660, []), [540, 570, 600, 630]))
test('booked slots are left out', () => assert.deepEqual(freeSlots(540, 660, [570, 600]), [540, 630]))
test('a slot ends by closing time', () => assert.deepEqual(freeSlots(540, 600, [], 45), [540]))
`,
  'test/clock.test.ts': `import assert from 'node:assert/strict'
import { test } from 'node:test'
import { clock } from '../src/slots.ts'

test('pads hours and minutes', () => assert.equal(clock(545), '09:05'))
test('noon', () => assert.equal(clock(720), '12:00'))
`,
  'scripts/bundle.mjs': `// The app's sources for a store track, with a manifest of every file's size and hash. The upload is a dry run here.
import { createHash } from 'node:crypto'
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'

const channel = process.argv[2] ?? 'nightly'
const files = readdirSync('src', { recursive: true, withFileTypes: true }).filter(f => f.isFile()).map(f => \`\${f.parentPath}/\${f.name}\`)
const manifest = files.map(path => {
  const bytes = readFileSync(path)
  return { path, size: bytes.length, sha256: createHash('sha256').update(bytes).digest('hex') }
})
mkdirSync('dist', { recursive: true })
writeFileSync('dist/manifest.json', JSON.stringify({ channel, files: manifest }, null, 2))
for (const f of manifest)
  console.log(\`\${f.path.padEnd(24)} \${String(f.size).padStart(6)} B  \${f.sha256.slice(0, 12)}\`)
console.log(\`\${manifest.length} files for the \${channel} track\`)
console.log(\`PUT \${process.env.API_URL}/builds/\${channel} (Authorization: Bearer \${process.env.STORE_TOKEN})\`)
console.log('Dry run: nothing uploaded.')
`,
}

// Gitea's act_runner, in Docker on the host's network: its jobs run in containers of the CI image (node and git) on
// that network too, so they reach Kova at localhost:3003 as the runner does. Registered once per fresh server.
const RUNNER = 'kova-tour-runner'
const CI_IMAGE = 'kova-tour-ci'
const docker = (...args) => execFileSync('docker', args, { encoding: 'utf8' })
async function startRunner(mira) {
  if (spawnSync('docker', ['image', 'inspect', CI_IMAGE]).status)
    execFileSync('docker', ['build', '-q', '-t', CI_IMAGE, '-'], { input: 'FROM node:26-alpine\nRUN apk add --no-cache git bash\n' })
  if (facts.runner) {
    docker('start', RUNNER)
    return
  }
  spawnSync('docker', ['rm', '-f', RUNNER])
  spawnSync('docker', ['volume', 'rm', RUNNER])
  const config = `${STATE}runner.yaml`
  writeFileSync(config, 'runner:\n  capacity: 2\ncontainer:\n  network: host\n  force_pull: false\n')
  const { token } = await (await mira.get('/api/admin/runners')).json()
  docker('run', '-d', '--name', RUNNER, '--network', 'host', '-v', '/var/run/docker.sock:/var/run/docker.sock', '-v', `${RUNNER}:/data`, '-v', `${config}:/config.yaml:ro`, '-e', 'CONFIG_FILE=/config.yaml', '-e', `GITEA_INSTANCE_URL=${BASE}`, '-e', `GITEA_RUNNER_REGISTRATION_TOKEN=${token}`, '-e', 'GITEA_RUNNER_NAME=build-1', '-e', `GITEA_RUNNER_LABELS=ubuntu-latest:docker://${CI_IMAGE}`, 'gitea/act_runner:0.6.1')
  for (let i = 0; i < 60 && !(await (await mira.get('/api/admin/runners')).json()).runners.length; i++)
    await sleep(500)
  facts.runner = true
  saveFacts()
}

const DONE = ['success', 'failure', 'cancelled', 'skipped']
/** Waits until a repo's CI runs are all done (`job` given: that job of run `number`). */
async function ciDone(page, repo, number, job) {
  for (let i = 0; i < 600; i++) {
    if (number) {
      const run = await (await page.request.get(`${BASE}/api/repos/${repo}/actions/runs/${number}`)).json()
      if (DONE.includes(run.jobs.find(j => j.name === job)?.status))
        return
    }
    else {
      const { runs } = await (await page.request.get(`${BASE}/api/repos/${repo}/actions/runs`)).json()
      if (runs.length && runs.every(r => DONE.includes(r.status)))
        return
    }
    await sleep(500)
  }
  throw new Error(`CI on ${repo} never finished`)
}

/**
 * Once per fresh server: the outside CI's token (alice's), webhooks to it and the chat (an admin's, as they're local),
 * the app's workflow with its secret and variable, and a runner (started again on every run).
 */
async function prepare() {
  const as = async user => {
    const api = await request.newContext({ baseURL: BASE })
    const r = await api.post('/api/auth/login', { data: { login: user, password: PASSWORD } })
    if (!r.ok())
      throw new Error(`sign-in ${user}: ${r.status()}`)
    return api
  }
  const alice = await as('alice')
  const mira = await as('mira')
  if (!facts.ci) {
    commitInto('acme/mobile-app', { files: CI_FILES, message: 'CI: tests in two shards, then the bundle', who: 'bob' })
    for (const [name, value, secret] of [['STORE_TOKEN', 'st_8f3a61c0d29b4e77', true], ['API_URL', 'https://store.acme.test', false]]) {
      const r = await alice.post('/api/repos/acme/mobile-app/actions/secrets', { data: { name, value, secret } })
      if (!r.ok())
        throw new Error(`secret ${name}: ${r.status()} ${await r.text()}`)
    }
    facts.ci = true
    saveFacts()
  }
  await startRunner(mira)
  if (!facts.hooks) {
    facts.ciToken = (await (await alice.post('/api/me/tokens', { data: { name: 'Woodpecker CI' } })).json()).token
    for (const [repo, url, format, events] of [
      ['acme/website', `${HOOKS}/ci`, 'github', ['push', 'pull_request']],
      ['acme/website', `${HOOKS}/discord`, 'discord', ['push', 'issues', 'issue_comment', 'pull_request']],
      ['acme/mobile-app', `${HOOKS}/discord`, 'discord', ['push', 'issues', 'pull_request']],
    ]) {
      const r = await mira.post(`/api/repos/${repo}/hooks`, { data: { url, events, format } })
      if (!r.ok())
        throw new Error(`webhook ${repo}: ${r.status()} ${await r.text()}`)
    }
    facts.hooks = true
    saveFacts()
  }
  await alice.dispose()
  await mira.dispose()
}

// ─── alice's laptop: an SSH key, a profile picture, a terminal ───

const KEY = `${STATE}id_ed25519`
async function keygen() {
  if (!existsSync(KEY))
    execFileSync('ssh-keygen', ['-q', '-t', 'ed25519', '-N', '', '-C', 'alice@laptop', '-f', KEY])
}

/** Her profile picture: an illustration drawn once (no photos of real people). */
async function drawAvatar(browser) {
  const file = `${STATE}avatar.png`
  if (existsSync(file))
    return file
  const page = await browser.newPage({ viewport: { width: 600, height: 600 } })
  await page.setContent(`<body style="margin:0"><svg id="a" width="512" height="512" viewBox="0 0 512 512" xmlns="http://www.w3.org/2000/svg">
    <defs><linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ff9a5a"/><stop offset=".55" stop-color="#ffcf8a"/><stop offset="1" stop-color="#ffe9c7"/></linearGradient></defs>
    <rect width="512" height="512" fill="url(#sky)"/><circle cx="330" cy="200" r="70" fill="#fff4e0"/>
    <path d="M0 360 120 230l90 90 80-120 120 150 102-70v232H0z" fill="#2f6bdb"/><path d="M0 420c90-40 170 20 256-10s170-30 256 10v92H0z" fill="#1d3f8a"/>
  </svg></body>`)
  await page.locator('#a').screenshot({ path: file })
  await page.close()
  return file
}

/** The booking screen's design, for Git LFS: a mock-up drawn once. */
async function drawDesign(browser) {
  const file = `${STATE}booking-screen.png`
  if (existsSync(file))
    return file
  const page = await browser.newPage({ viewport: { width: 900, height: 900 }, deviceScaleFactor: 2 })
  const slot = (y, time, free) => `<rect x="24" y="${y}" width="342" height="64" rx="16" fill="${free ? '#fff' : '#eef1f6'}" stroke="#d6dbe5"/>
    <text x="48" y="${y + 40}" font-size="20" font-weight="600" fill="${free ? '#1b2333' : '#98a1b3'}">${time}</text>
    <text x="342" y="${y + 40}" font-size="16" text-anchor="end" fill="${free ? '#2f6bdb' : '#98a1b3'}">${free ? 'Free' : 'Booked'}</text>`
  await page.setContent(`<body style="margin:0"><svg id="d" width="390" height="844" viewBox="0 0 390 844" xmlns="http://www.w3.org/2000/svg" font-family="Inter, system-ui, sans-serif">
    <rect width="390" height="844" fill="#f6f7fb"/><rect width="390" height="190" fill="#2f6bdb"/>
    <text x="24" y="96" font-size="15" fill="#cfe0ff">Bistro Lipa · Friday 12 December</text>
    <text x="24" y="140" font-size="32" font-weight="700" fill="#fff">Book a table</text>
    ${[['12:00', false], ['12:30', true], ['13:00', true], ['13:30', false], ['18:00', true], ['18:30', true], ['19:00', false]].map(([t, f], i) => slot(220 + i * 80, t, f)).join('')}
    <rect x="24" y="764" width="342" height="56" rx="28" fill="#ff8a3d"/><text x="195" y="799" font-size="18" font-weight="700" fill="#fff" text-anchor="middle">Confirm 12:30 · 2 people</text>
  </svg></body>`)
  await page.locator('#d').screenshot({ path: file })
  await page.close()
  return file
}

/** git's colours as HTML. */
function ansi(text) {
  let open = 0
  // eslint-disable-next-line no-control-regex -- git's colour codes start with ESC
  return text.replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]).replace(/\x1B\[([\d;]*)m/g, (_, codes) => {
    const close = '</span>'.repeat(open)
    const classes = codes.split(';').map(c => ({ 1: 'b', 31: 'r', 32: 'g', 33: 'y', 36: 'c' })[c]).filter(Boolean)
    open = classes.length ? 1 : 0
    return classes.length ? `${close}<span class="${classes.join(' ')}">` : close
  }) + '</span>'.repeat(open)
}

/** Types a command into the terminal page, runs it for real (in `dir`, as alice, over SSH with her key) and shows its output. */
function terminal(page, h, dir) {
  let cwd = dir
  const env = {
    ...process.env,
    GIT_CONFIG_GLOBAL: '/dev/null',
    GIT_CONFIG_NOSYSTEM: '1',
    GIT_AUTHOR_NAME: 'Alice Kranjc',
    GIT_AUTHOR_EMAIL: 'alice@demo.test',
    GIT_COMMITTER_NAME: 'Alice Kranjc',
    GIT_COMMITTER_EMAIL: 'alice@demo.test',
    GIT_SSH_COMMAND: `ssh -i ${KEY} -o IdentitiesOnly=yes -o StrictHostKeyChecking=no -o UserKnownHostsFile=/dev/null -o LogLevel=ERROR`,
    // git-lfs from .work/bin if it's there, else the system's.
    PATH: `${WORK}bin:${process.env.PATH}`,
  }
  return {
    /** A command the viewer doesn't see (git lfs install, which a laptop has done long ago). */
    quiet: cmd => execFileSync('bash', ['-c', cmd], { cwd, env }),
    async run(cmd) {
      await page.evaluate(() => window.__term.prompt())
      await h.pause(400)
      for (const c of cmd) {
        await page.evaluate(c => window.__term.type(c), c)
        await sleep(25 + Math.random() * 45)
      }
      await h.pause(350)
      let out = ''
      if (cmd.startsWith('cd ')) {
        cwd = join(cwd, cmd.slice(3))
        await page.evaluate(d => window.__term.dir = `${window.__term.dir}/${d}`, cmd.slice(3))
      }
      else {
        // Our own fixed command lines, through bash for one stream of stdout and stderr in order.
        const r = spawnSync('bash', ['-c', `${cmd.replace(/^git /, 'git -c color.ui=always ')} 2>&1`], { cwd, env, encoding: 'utf8' })
        if (r.status)
          throw new Error(`${cmd}: ${r.stdout}`)
        // OpenSSH 10's warning about the key exchange (ssh2 has no post-quantum one yet).
        out = ansi(r.stdout.split('\n').filter(l => !l.startsWith('**')).join('\n').trimEnd())
      }
      await page.evaluate(o => window.__term.output(o), out)
      await h.pause(700)
    },
  }
}

/** A pull request that conflicts with main: main gets the phone number in the footer, bob's branch from before it the hours. */
async function conflicting() {
  const footer = line => `<template>\n  <footer>\n    <p>Acme Studio · Trubarjeva 10, Ljubljana</p>\n    <p>${line}</p>\n  </footer>\n</template>\n`
  commitInto('acme/website', { files: { 'components/SiteFooter.vue': footer('+386 1 234 56 78') }, message: 'Phone number in the footer', who: 'carol' })
  commitInto('acme/website', { branch: 'footer-hours', from: 'origin/main~1', files: { 'components/SiteFooter.vue': footer('Mon–Fri 9:00–17:00') }, message: 'Opening hours in the footer', who: 'bob' })
  const bob = await request.newContext({ baseURL: BASE })
  await bob.post('/api/auth/login', { data: { login: 'bob', password: PASSWORD } })
  const r = await bob.post('/api/repos/acme/website/pulls', { data: { title: 'Opening hours in the footer', body: 'The client asked for them on every page.', head: 'footer-hours', base: 'main' } })
  if (!r.ok())
    throw new Error(`pull: ${r.status()} ${await r.text()}`)
  const { number } = await r.json()
  await bob.dispose()
  return number
}

/** A chat channel (a stand-in, not Discord's own look) with the webhook's messages; window.__chat(i) shows the i-th. */
async function chatPage(page, messages) {
  const esc = s => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c])
  // Every other piece between ``` is code (the first word its language), the rest text with `code` and [links](…).
  const md = s => esc(s.length > 260 ? `${s.slice(0, 260)}…` : s).split('```').map((part, i) => i % 2
    ? `<code>${part.replace(/^\w+\s/, '').trim()}</code>`
    : part.replace(/`([^`]+)`/g, '<code>$1</code>').replace(/\[([^\]]+)\]\(([^)]+)\)/g, '<a>$1</a>').replace(/\n/g, '<br>')).join('')
  const logo = readFileSync(new URL('../../docs/kova.svg', import.meta.url), 'utf8')
  const time = at => new Date(at).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Ljubljana' })
  await page.setContent(`<!doctype html><html><head><meta charset="utf-8"><style>
    html, body { margin: 0; height: 100%; }
    body { display: grid; grid-template-columns: 240px 1fr; background: #1e2026; color: #dcdee3; font: 16px/1.45 Inter, system-ui, sans-serif; }
    nav { background: #17181c; padding: 18px 12px; } nav b { display: block; margin: 0 8px 18px; font-size: 15px; color: #fff; }
    nav div { padding: 7px 10px; border-radius: 6px; color: #8e939e; } nav .on { background: #2b2d34; color: #fff; }
    main { display: flex; flex-direction: column; min-height: 0; }
    header { padding: 16px 24px; border-bottom: 1px solid #2b2d34; font-weight: 700; color: #fff; }
    #list { flex: 1; overflow: hidden; display: flex; flex-direction: column; justify-content: flex-end; padding: 12px 24px 28px; gap: 2px; }
    .m { display: grid; grid-template-columns: 44px 1fr; gap: 14px; padding: 8px 0; animation: in .35s ease-out; }
    .m svg { width: 40px; height: 40px; border-radius: 50%; }
    .who { font-weight: 700; color: #fff; } .tag { margin-left: 6px; padding: 1px 5px; border-radius: 4px; background: #5865f2; color: #fff; font-size: 11px; vertical-align: 2px; }
    .when { margin-left: 8px; color: #80848e; font-size: 13px; } a { color: #4fa3ff; } code { padding: 1px 5px; border-radius: 4px; background: #2b2d34; font: 14px 'JetBrains Mono', monospace; }
    @keyframes in { from { opacity: 0; transform: translateY(12px) } }
  </style></head><body><nav><b>Acme Studio</b><div># general</div><div class="on"># acme-dev</div><div># random</div></nav>
  <main><header># acme-dev</header><div id="list"></div></main>
  <script>
    const items = ${JSON.stringify(messages.map(m => ({ html: md(m.content ?? ''), when: time(m.at) })))}
    window.__chat = i => {
      const m = document.createElement('div')
      m.className = 'm'
      m.innerHTML = ${JSON.stringify(logo)} + '<div><span class="who">Kova</span><span class="tag">APP</span><span class="when">Today at ' + items[i].when + '</span><div>' + items[i].html + '</div></div>'
      document.getElementById('list').append(m)
    }
  </script></body></html>`)
  await page.addScriptTag({ content: `(${overlay})()` })
}

/** Two phones side by side on the site's origin (its cookies), each Kova in an iframe at a phone's width. */
async function phonePage(page) {
  await page.goto(`${BASE}/api/health`)
  await page.setContent(`<!doctype html><html><head><meta charset="utf-8"><style>
    html, body { margin: 0; height: 100%; }
    body { display: flex; align-items: center; justify-content: center; gap: 90px; background: radial-gradient(ellipse at 30% 10%, #1f3d7a, #0b1322 70%); }
    .phone { width: 336px; height: 712px; padding: 12px; border-radius: 52px; background: #0a0a0c; box-shadow: 0 40px 80px -20px #000c, 0 0 0 2px #2c2f36; }
    .screen { width: 336px; height: 712px; overflow: hidden; border-radius: 40px; background: #fff; }
    iframe { width: 390px; height: 827px; border: 0; transform: scale(.8615); transform-origin: 0 0; }
  </style></head><body>
    <div class="phone"><div class="screen"><iframe id="left" src="${BASE}/"></iframe></div></div>
    <div class="phone"><div class="screen"><iframe id="right" src="${BASE}/acme/website/board"></iframe></div></div>
  </body></html>`)
  await page.addScriptTag({ content: `(${overlay})()` })
  for (const frame of page.mainFrame().childFrames()) {
    await frame.waitForLoadState('load')
    await frame.waitForFunction(() => document.getElementById('__nuxt')?.__vue_app__?.$nuxt?.isHydrating === false, null, { timeout: 30_000 })
  }
  await sleep(1500)
}

const tab = (page, name) => page.getByRole('tab', { name: new RegExp(`^${name}\\b`) })
/** A field of an issue's sidebar, by the heading over it (its combobox is named by its value). */
const side = (page, heading) => page.getByRole('complementary').locator('.input').nth(['Assignees', 'Labels', 'Milestone'].indexOf(heading)).locator('.field').first()

const scenes = {
  async intro(b) {
    chapter('Intro')
    await card(b, {
      kicker: 'Kova · a tour, 4 December 2026',
      title: 'A lightweight self-hosted git forge, with a UI people enjoy using',
      say: 'This is Kova: a lightweight self-hosted git forge, with a UI people enjoy using.',
      subtitle: 'Code, pull requests with review, CI on your own runners, issues on boards and time tracking; the most voted\nrequests from Gitea, GitLab and Forgejo: subgroups, confidential issues, snippets; migrations from all of them\nand GitHub. Recorded on demo data.',
      ms: 7000,
    })
  },

  async signin(b) {
    chapter('1 · Sign in and home')
    await scene(b, { name: 'signin', role: 'ALICE', state: state('alice'), start: '/login', context: { storageState: undefined } }, async (page, h) => {
      await h.say('Alice runs Acme Studio, a small web agency. Her team keeps its code on its own Kova.', 1500)
      await h.say('A password, or an account elsewhere: GitHub, Google, or the company\'s single sign-on over OpenID Connect.')
      await h.hover(page.getByRole('link', { name: 'Continue with GitHub' }))
      await h.pause(900)
      await h.hover(page.getByRole('link', { name: 'Continue with Acme SSO' }))
      await h.pause(1200)
      await h.type(h.field('Username or email'), 'alice', { delay: 80 })
      await h.type(h.field('Password'), PASSWORD, { delay: 40 })
      await h.click(page.getByRole('button', { name: 'Sign in' }))
      await page.waitForURL(u => u.pathname === '/')
      await h.hydrated()
      await h.say('Home: everything that happens in the repositories she watches. Issues, reviews, merges, releases.', 3500)
      await h.scroll(450, 1600)
      await h.top()
      await h.say('Her repositories, and her organizations on the left.')
      await h.click(tab(page, 'Repositories'))
      await h.pause(2500)
    })
  },

  async repo(b) {
    chapter('2 · A repository')
    await scene(b, { name: 'repo', role: 'ALICE', state: state('alice'), start: '/explore' }, async (page, h) => {
      await h.say('Explore: repositories, organizations and people on this server.', 2000)
      await h.click(tab(page, 'People'))
      await h.pause(1500)
      await h.click(tab(page, 'Repositories'))
      await h.say('acme/kova is Kova\'s own source: a real repository with a real history.')
      await h.click(page.getByRole('link', { name: /^acme\/kova/ }))
      await page.waitForURL(/\/acme\/kova$/)
      await h.hydrated()
      await h.say('The repository\'s home: the whole tree on the left; each file with its last commit, the README under them.', 2500)
      await h.scroll(700, 2200)
      await h.scroll(700, 2200)
      await h.top()
      await h.say('Clone over HTTP with a password or token, or over SSH with a key.')
      await h.click(page.getByRole('button', { name: 'Clone' }))
      await h.pause(1200)
      await h.click(page.getByRole('button', { name: 'SSH', exact: true }))
      await h.pause(1800)
      await page.keyboard.press('Escape')
      await h.say('Star it, and watch it to hear about its issues and pull requests.')
      await h.click(page.getByRole('button', { name: /^Star/ }))
      await h.pause(1500)
    })
  },

  async code(b) {
    chapter('3 · Browsing code')
    await scene(b, { name: 'code', role: 'ALICE', state: state('alice'), start: '/acme/kova' }, async (page, h) => {
      await h.say('The tree holds every file of the commit, virtualized: thousands load at once. Type to find one.', 1000)
      await h.type(page.getByRole('textbox', { name: 'Search…' }), 'pulls.ts', { delay: 90 })
      await h.pause(1000)
      await h.click(page.getByRole('treeitem', { name: 'pulls.ts' }).first())
      await page.waitForURL(/blob\/main\/server\/utils\/pulls\.ts/)
      await page.locator('[data-column-number="1"]').first().waitFor()
      await h.say('Highlighted code, with blame, history, raw and download above it.', 2500)
      await h.say('Click a line number, shift-click another: the link points at those lines.')
      await h.click(page.locator('[data-column-number="12"]').first())
      await page.keyboard.down('Shift')
      await h.click(page.locator('[data-column-number="19"]').first())
      await page.keyboard.up('Shift')
      await h.pause(1800)
      await h.say('Blame: who changed each line last, and in which commit.')
      await h.click(page.getByRole('link', { name: 'Blame' }))
      await page.waitForURL(/\/blame\//)
      await h.hydrated()
      await h.pause(2500)
      await h.say('Ctrl+K goes anywhere: a file, a branch, a repository, a page. Every word typed must match.')
      await h.key('Control+k')
      await page.keyboard.type('board card', { delay: 110 })
      await h.pause(1200)
      await h.click(h.option('components/BoardCard.vue', false))
      await page.waitForURL(/\/blob\/.*BoardCard/)
      await h.hydrated()
      await h.pause(2000)
      await h.say('Its first line searches the code: git grep at any branch, every match with its lines.')
      await h.key('Control+k')
      await page.keyboard.type('refMoved', { delay: 110 })
      await h.pause(700)
      await h.key('Enter')
      await page.waitForURL(/\/search/)
      await h.hydrated()
      await h.pause(3000)
      await h.scroll(500, 1800)
    })
  },

  async history(b) {
    chapter('4 · History, branches and releases')
    await scene(b, { name: 'commits', role: 'ALICE', state: state('alice'), start: '/acme/kova' }, async (page, h) => {
      await h.say('The history: commits grouped by day, with their checks, a page at a time.', 300)
      await h.click(tab(page, 'Commits'))
      await page.waitForURL(/\/commits/)
      await h.hydrated()
      await h.pause(1500)
      await h.scroll(450, 1500)
      await h.top()
      await h.say('A commit: the files it changed as a tree, beside every diff.')
      // A commit with a few files changed and a one-line message, if it's still on the first page; else the newest.
      const pick = page.getByRole('link', { name: /^Implement windowed rendering for board columns/ })
      await h.click(await pick.count() ? pick.first() : page.locator('main a[href*="/commit/"]').first())
      await page.waitForURL(/\/commit\//)
      await page.locator('[data-column-number]').first().waitFor()
      await h.pause(1500)
      await h.scroll(700, 2000, page.locator('.code-view').first())
      await h.say('Side by side or unified, remembered. A file in the tree jumps to its diff.')
      await h.click(page.getByRole('button', { name: 'Unified' }))
      await h.pause(1500)
      const file = page.getByRole('treeitem', { name: 'useDragSort.ts' })
      if (await file.count()) {
        await h.click(file.first())
        await h.pause(2000)
      }
      await h.click(page.getByRole('button', { name: 'Split' }))
      await h.pause(1500)
    })
    await scene(b, { name: 'refs', role: 'ALICE', state: state('alice'), start: '/acme/website' }, async (page, h) => {
      await h.say('Under the README: the latest release, and the languages the code is written in.', 600)
      await h.show(page.getByRole('heading', { name: 'Languages' }))
      await h.pause(2200)
      await h.top()
      await h.say('Branches: how far each one is ahead of main and behind it, and its pull request.')
      await h.click(page.getByRole('link', { name: /branches/ }))
      await page.waitForURL(/\/branches/)
      await h.hydrated()
      await h.pause(3000)
      await h.say('Releases: notes in markdown and files to download, on a tag pushed or made right here.')
      await h.go('/acme/website/releases')
      await h.pause(3500)
      await h.say('Every branch and tag downloads as a zip or a tarball, streamed from git archive.')
      await h.go('/acme/website')
      await h.click(page.getByRole('button', { name: 'Download main' }))
      await h.pause(2200)
      await page.keyboard.press('Escape')
      await h.pause(400)
    })
  },

  async issues(b) {
    chapter('5 · Issues and milestones')
    await scene(b, { name: 'issues', role: 'ALICE', state: state('alice'), start: '/acme/website/issues' }, async (page, h) => {
      await h.say('Issues: labels, milestones, the people on them, and the time spent so far.', 2500)
      await h.say('Filters live in the URL, so a view can be bookmarked or sent to someone.')
      await h.choose('Label', 'bug')
      await h.pause(2000)
      await h.say('Milestones: due dates and how far along each one is.')
      await h.click(h.box('Milestone'))
      await h.click(page.locator(':is(.dialog[open], :popover-open)').getByText('All milestones'))
      await page.waitForURL(/\/milestones/)
      await h.hydrated()
      await h.pause(2500)
      await h.click(page.getByRole('link', { name: 'v1.1: dark mode and blog' }))
      await page.waitForURL(/\/issues/)
      await h.hydrated()
      await h.pause(1500)
      await h.click(page.getByRole('link', { name: /^Dark mode design feature/ }))
      await page.waitForURL(/\/issues\/2$/)
      await h.hydrated()
      await h.say('An issue: markdown and comments, its people, labels and milestone, and time spent against the estimate.', 3500)
      await h.scroll(450, 2500)
      await h.top()
    })
    await scene(b, { name: 'new-issue', role: 'ALICE', state: state('alice'), start: '/acme/website/issues' }, async (page, h) => {
      await h.say('A new one: the client wants visitors to get a copy of their message.', 300)
      await h.click(page.getByRole('link', { name: 'New issue' }))
      await page.waitForURL(/\/issues\/new/)
      await h.hydrated()
      await h.type(h.field('Title'), 'Contact form: send the visitor a copy of their message', { delay: 30 })
      await h.say('Markdown with a toolbar and shortcuts: task lists, code, #12 for an issue, @name for a person.')
      await h.type(page.getByRole('textbox', { name: /^Markdown:/ }), 'Visitors should get a copy of what they sent, so they know it arrived.\n\n- [ ] Email with their message\n- [ ] Sent from `server/api/contact.post.ts`\n- [ ] At most one copy a minute per address\n\nSame look as the dark mode emails in #2.', { delay: 12 })
      await h.click(page.getByRole('tab', { name: 'Preview' }))
      await h.pause(2500)
      await h.say('A label and who\'s on it.')
      await h.click(h.box('Labels'))
      await h.click(h.option('feature'))
      await page.keyboard.press('Escape')
      await h.click(h.box('Assignees'))
      await h.click(h.option('bob', false))
      await page.keyboard.press('Escape')
      await h.pause(600)
      await h.click(page.getByRole('button', { name: 'Open issue' }))
      await page.waitForURL(/\/issues\/\d+$/)
      await h.hydrated()
      facts.issue = Number(page.url().match(/(\d+)$/)[1])
      saveFacts()
      await h.say('Its tasks tick right in the text, for anyone who may edit it.', 1000)
      await h.click(page.locator('input[type=checkbox][data-line]').first())
      await h.pause(1500)
      await h.say('In the sidebar: a milestone and an estimate.')
      await h.click(side(page, 'Milestone'))
      await h.click(h.option('v1.1: dark mode and blog'))
      await h.type(page.getByRole('textbox', { name: 'Estimate' }), '3h', { delay: 120 })
      await page.keyboard.press('Enter')
      await h.pause(1200)
      await h.say('An @mention tells carol, in Kova and by email. Ctrl+Enter sends.')
      await h.type(page.getByRole('textbox', { name: 'Leave a comment' }), '@carol which SMTP settings does the client\'s host need?', { delay: 30 })
      await h.key('Control+Enter')
      await h.pause(2500)
    })
  },

  async board(b) {
    chapter('6 · The kanban board')
    const column = (page, name) => page.locator('section.board-column').filter({ has: page.locator('header span', { hasText: new RegExp(`^${name}$`) }) }).first()
    const card = (page, n) => page.locator(`[data-drag="card"][data-key="${n}"]`)
    const scroller = page => page.locator('.overflow-x-auto').filter({ has: page.locator('section.board-column') }).first()
    await scene(b, { name: 'board', role: 'ALICE', state: state('alice'), start: '/acme/website/board' }, async (page, h) => {
      await h.say('The board: every open issue in a column, with its labels, people and time against the estimate.', 3000)
      await h.say('Drag a card: it lifts, a gap opens where it would land, the other cards slide aside.')
      await h.drag(card(page, facts.issue), card(page, 2), { at: { x: 0.5, y: 0.2 } })
      await h.pause(1500)
      await scroller(page).evaluate(e => e.scrollBy({ left: 330, behavior: 'smooth' }))
      await h.say('Dropped in the last column, an issue is closed. Dragged out again, it opens.')
      await h.pause(900)
      await h.drag(card(page, 9), column(page, 'Done').locator('[data-drag="card"]').first(), { at: { x: 0.5, y: 0.2 } })
      await h.pause(1800)
      await scroller(page).evaluate(e => e.scrollTo({ left: 0, behavior: 'smooth' }))
      await h.pause(700)
      await h.say('Columns move by their header; add, rename and delete them in their menu.')
      await h.drag(column(page, 'To do').locator('header span').first(), column(page, 'Backlog').locator('header'), { at: { x: 0.15, y: 0.5 } })
      await h.pause(1500)
      await h.say('Filter by words, labels or people, or only yours. It runs on the server and stays in the URL.')
      await h.type(page.getByRole('textbox', { name: 'Filter by title, label, person' }), 'contact', { delay: 110 })
      await h.pause(2000)
      await h.type(page.getByRole('textbox', { name: 'Filter by title, label, person' }), '', { delay: 0, clear: true })
      await h.click(page.getByRole('button', { name: 'Mine' }))
      await h.pause(2000)
      await h.click(page.getByRole('button', { name: 'Mine' }))
      await h.say('No mouse? Every card has a menu: up, down, or to any column. On phones too.')
      await h.click(page.getByRole('button', { name: `Move #${facts.issue}` }))
      await h.pause(2200)
      await page.keyboard.press('Escape')
      await h.pause(500)
    })
    await scene(b, { name: 'org-board', role: 'ALICE', state: state('alice'), start: '/acme?tab=board' }, async (page, h) => {
      await h.say('The organization\'s board: all of Acme\'s repositories side by side, lined up by column name.', 3000)
      await h.say('Thousands of cards stay smooth: columns load 50 at a time and render only what\'s in view.')
      const done = page.locator('[data-drop="org-card"]').last()
      await page.locator('.overflow-x-auto').filter({ has: done }).last().evaluate(e => e.scrollTo({ left: e.scrollWidth, behavior: 'smooth' }))
      await h.pause(900)
      const box = await done.boundingBox()
      await h.glide(box.x + box.width / 2, 450)
      for (let i = 0; i < 24; i++) {
        await page.mouse.wheel(0, 520)
        await h.pause(120)
      }
      await h.pause(1500)
    })
  },

  async pull(b) {
    chapter('7 · A pull request, reviewed and merged')
    await scene(b, { name: 'pull', role: 'ALICE', state: state('alice'), start: '/acme/website/pulls' }, async (page, h) => {
      await h.say('Pull requests: open ones, drafts and merged, with their checks and reviews.', 2500)
      await h.click(page.getByRole('link', { name: /^Dark mode toggle/ }).first())
      await page.waitForURL(/\/pull\/23/)
      await h.hydrated()
      await h.say('Carol\'s dark mode toggle. A pull request is an issue with a branch: comments, labels, people and time work the same.', 2500)
      await h.scroll(380, 2200)
      await h.say('Its checks come from an outside CI. main\'s rules: one approval and a green ci/test before it merges.')
      await h.show(page.getByText(/No conflicts with main/))
      await h.pause(3500)
      await h.top()
      await h.say('"Fixes #2" in its text closes the Dark mode issue once it merges.')
      await h.click(page.getByRole('button', { name: 'Edit', exact: true }))
      const text = page.getByRole('textbox', { name: /^Markdown:/ }).first()
      await h.click(text)
      await page.keyboard.press('Control+End')
      await page.keyboard.type('\n\nFixes #2', { delay: 60 })
      await h.pause(600)
      await h.click(page.getByRole('button', { name: 'Save', exact: true }).first())
      await h.pause(1500)
    })
    await scene(b, { name: 'review', role: 'ALICE', state: state('alice'), start: '/acme/website/pull/23?tab=files' }, async (page, h) => {
      await h.say('Files changed: the diff beside its tree, split or unified, each file ticked Viewed as you go.', 1500)
      await h.click(page.getByRole('button', { name: 'Unified' }))
      await h.pause(1200)
      await h.click(page.getByRole('button', { name: 'Split' }))
      await h.say('The + in the gutter comments on a line. "Suggest a change" puts the line in, ready to edit.')
      const line = page.locator('[data-line-index]').filter({ hasText: 'button' }).first()
      await h.hover(line)
      await h.pause(400)
      await h.click(page.locator('[data-utility-button]').first())
      await h.click(page.getByRole('button', { name: 'Suggest a change' }))
      await h.pause(1500)
      // The button keeps the focus: back into the text, or Enter presses it again.
      await h.click(page.getByRole('textbox', { name: 'Comment on this line (markdown)' }), { pause: 100 })
      await page.keyboard.press('Control+A')
      await page.keyboard.type('Both, as you said:\n```suggestion\n  <button :aria-pressed="dark" aria-label="Dark mode" @click="dark = !dark">{{ dark ? \'Light\' : \'Dark\' }}</button>\n```', { delay: 18 })
      await h.pause(800)
      await h.click(page.getByRole('button', { name: 'Add single comment' }))
      await h.say('The suggestion shows as a change. Apply commits it to carol\'s branch.', 2500)
      await h.click(page.getByRole('button', { name: 'Apply', exact: true }).first())
      await h.toast('Applied').waitFor()
      await h.pause(1500)
      await h.say('The CI hears the push through a webhook and reports back on the new commit.')
      await h.click(tab(page, 'Conversation'))
      await h.pause(1500)
      // The CI's statuses arrive a few seconds later: the wait and the reload are left out.
      await h.skip(async () => {
        await sleep(5000)
        await page.reload()
        await h.hydrated()
      })
      await h.show(page.getByText(/No conflicts with main/))
      await h.pause(2500)
      await h.say('Merge, squash or rebase, without a worktree: main moves only if it\'s still where it was.')
      await h.click(page.getByRole('button', { name: 'How to merge' }))
      await h.click(h.option('Squash and merge', false))
      await h.click(page.getByRole('button', { name: 'Squash and merge' }))
      await page.getByText(/merged it into/).waitFor()
      await h.pause(1200)
      await h.say('Merged. The branch can go, and "Fixes #2" closed the issue.')
      await h.click(page.getByRole('button', { name: /^Delete feature\/dark-mode/ }))
      await h.pause(1500)
      await h.go('/acme/website/issues/2')
      await h.pause(3000)
    })
  },

  async edit(b) {
    chapter('8 · Editing in the browser')
    await scene(b, { name: 'edit', role: 'ALICE', state: state('alice'), start: '/acme/website/blob/main/README.md' }, async (page, h) => {
      await h.say('Small changes don\'t need a clone: edit the file right here, highlighted as you type.', 300)
      await h.click(page.getByRole('link', { name: 'Edit this file' }))
      await page.waitForURL(/\/edit\//)
      await h.hydrated()
      await h.click(page.getByRole('textbox', { name: 'README.md' }), { pause: 100 })
      await page.keyboard.press('Control+End')
      await page.keyboard.type('\n## Deploys\n\nA push to `main` goes to staging, a tag to production.\n', { delay: 30 })
      await h.pause(800)
      await h.say('main is protected, so the commit goes to a new branch with a pull request.')
      await h.click(page.getByRole('button', { name: 'Commit changes…' }))
      await h.type(h.field('Message'), 'README: how deploys work', { delay: 40 })
      await h.click(page.getByRole('radio', { name: /new branch/ }))
      await h.type(h.field('New branch'), 'docs/deploys', { delay: 50, clear: true })
      await h.click(page.getByRole('button', { name: 'Commit', exact: true }))
      await page.waitForURL(/\/compare\//)
      await h.hydrated()
      await h.say('Comparing the branches: its commits, the diff, and whether it merges cleanly.', 2500)
      await h.click(page.getByRole('button', { name: 'Open pull request' }))
      await page.waitForURL(/\/pull\/\d+/)
      await h.hydrated()
      await h.say('A pull request, and the CI is already on it.', 2500)
    })
    await scene(b, { name: 'tree', role: 'ALICE', state: state('alice'), start: '/acme/mobile-app' }, async (page, h) => {
      await h.say('The tree has a menu on right click: edit, new file, upload, rename or move, delete, history.', 300)
      await h.click(page.getByRole('treeitem', { name: 'src', exact: true }).first())
      await h.click(page.getByRole('treeitem', { name: 'push.ts' }).first(), { button: 'right' })
      await h.pause(2500)
      await page.keyboard.press('Escape')
      await h.say('Files and folders drag onto a folder: one commit moves them all, straight to the branch or as a pull request.')
      await h.drag(page.getByRole('treeitem', { name: 'push.ts' }).first(), page.getByRole('treeitem', { name: 'views' }).first())
      await h.pause(2500)
      await h.say('Cancelled, the tree puts them back.')
      await h.click(h.dialog().getByRole('button', { name: 'Cancel' }))
      await h.pause(1500)
    })
  },

  async settings(b) {
    chapter('9 · Your settings: themes, keys, two-factor, MCP')
    const avatar = await drawAvatar(b)
    await keygen()
    await scene(b, { name: 'settings', role: 'ALICE', state: state('alice'), start: '/settings' }, async (page, h) => {
      await h.say('Settings: her picture, cropped square in the browser, her name, time zone and date formats.', 300)
      const [chooser] = await Promise.all([page.waitForEvent('filechooser'), h.click(page.getByRole('button', { name: 'Upload picture' }))])
      await chooser.setFiles(avatar)
      await h.pause(1800)
      await h.click(h.dialog().getByRole('button', { name: /^(Save|Use|Crop|Upload)/ }).last())
      await h.pause(1500)
      await h.say('Eleven themes, each with a light and a dark side. Hers only; everyone else keeps the site\'s.')
      for (const name of ['Catppuccin', 'Nord', 'Tokyo Night', 'Rosé Pine', 'Dracula'])
        await h.click(page.getByRole('radio', { name, exact: true }), { pause: 1100 })
      await h.say('Light, dark or as the device, from the account menu.')
      await h.click(page.getByRole('button', { name: /^Account menu/ }))
      await h.click(page.getByRole('button', { name: 'Dark', exact: true }))
      await page.keyboard.press('Escape')
      await h.pause(1200)
      for (const name of ['Tokyo Night', 'Gruvbox', 'Midnight'])
        await h.click(page.getByRole('radio', { name, exact: true }), { pause: 1100 })
      await h.click(page.getByRole('button', { name: /^Account menu/ }))
      await h.click(page.getByRole('button', { name: 'Light', exact: true }))
      await page.keyboard.press('Escape')
      await h.click(page.getByRole('radio', { name: 'The site\'s (Kova)' }), { pause: 800 })
      await h.say('Security: where she\'s signed in, two-factor sign-in with any authenticator app, her password.')
      await h.click(tab(page, 'Security'))
      await h.pause(1500)
      await h.scroll(300, 2500)
      await h.top()
      await h.say('Access tokens for git over HTTP and API clients, shown once, kept only as a hash.')
      await h.click(tab(page, 'Tokens'))
      await h.type(page.getByRole('textbox', { name: /^Token name/ }), 'laptop', { delay: 70 })
      await h.click(page.getByRole('button', { name: 'Create token' }))
      await h.pause(1500)
      await h.say('With one, an AI assistant works on issues and reviews through Kova\'s MCP server, as her: this line adds it to Claude Code.')
      await h.show(page.getByText(/^claude mcp add/))
      await h.pause(3000)
      await h.say('SSH keys: clone and push over SSH, served by Kova itself on its own port.')
      await h.click(tab(page, 'SSH keys'))
      await h.type(page.getByRole('textbox', { name: 'Public key' }), readFileSync(`${KEY}.pub`, 'utf8').trim(), { delay: 0 })
      await h.type(page.getByRole('textbox', { name: /^Name/ }), 'laptop', { delay: 70 })
      await h.click(page.getByRole('button', { name: 'Add key' }))
      await h.pause(2200)
    })
  },

  async terminal(b) {
    chapter('10 · Plain git and LFS from a terminal')
    const design = await drawDesign(b)
    const dir = `${OUT}term/`
    rmSync(dir, { recursive: true, force: true })
    mkdirSync(dir, { recursive: true })
    await scene(b, { name: 'terminal', role: 'TERMINAL', setup: page => terminalPage(page) }, async (page, h) => {
      const term = terminal(page, h, dir)
      await h.say('The same repositories over SSH, with the key she just added. Plain git, nothing to install.', 600)
      await term.run('git clone ssh://git@localhost:2225/acme/mobile-app.git')
      await term.run('cd mobile-app')
      await h.say('She fixes the Android 14 push prompt (issue #1) in her editor…', 1500)
      await h.skip(async () => writeFileSync(`${dir}mobile-app/src/push.ts`, `import { PushNotifications } from '@capacitor/push-notifications'\n\nexport async function registerPush() {\n  // Android 13+ asks at runtime: without this the prompt never shows\n  const { receive } = await PushNotifications.requestPermissions()\n  if (receive !== 'granted')\n    return\n  await PushNotifications.register()\n  // Firebase Cloud Messaging token, sent to the API\n}\n`))
      await term.run('git diff')
      await h.say('…and commits it with "Fixes #1": once it reaches main, the issue closes itself.')
      await term.run('git commit -qam "Ask for the push permission at runtime on Android 13+" -m "Fixes #1"')
      await h.say('Big files go through Git LFS, over SSH as over HTTP: the booking screen\'s design, say.')
      await h.skip(async () => {
        mkdirSync(`${dir}mobile-app/design`, { recursive: true })
        writeFileSync(`${dir}mobile-app/design/booking-screen.png`, readFileSync(design))
        term.quiet('git lfs install --local')
      })
      await term.run('git lfs track "design/*.png"')
      await term.run('git add .gitattributes design && git commit -qm "Booking screen design"')
      await term.run('git push')
      await h.pause(2500)
    })
    await scene(b, { name: 'after-push', role: 'ALICE', state: state('alice'), start: '/acme/mobile-app/issues/1' }, async (page, h) => {
      await h.say('Issue #1 is closed, by her commit, with a link to it.', 2500)
      await h.scroll(300, 1800)
      await h.say('The design lives in LFS; Kova shows the picture, not the pointer git keeps.')
      await h.go('/acme/mobile-app/blob/main/design/booking-screen.png')
      await h.pause(3000)
      await h.say('Home shows the push and the closed issue. Webhooks and notifications went out too.')
      await h.click(page.getByRole('link', { name: 'Kova', exact: true }).first())
      await page.waitForURL(u => u.pathname === '/')
      await h.hydrated()
      await h.pause(3500)
    })
  },

  async actions(b) {
    chapter('11 · Actions: CI on runners of your own')
    const repo = 'acme/mobile-app'
    await scene(b, { name: 'actions', role: 'ALICE', state: state('alice'), start: `/${repo}/actions`, setup: async (page, h) => {
      await ciDone(page, repo)
      await h.go(`/${repo}/actions`)
    } }, async (page, h) => {
      await h.say('Her push started the app\'s CI too: GitHub Actions workflows in the repository, run by Kova on its runners.', 2000)
      await h.click(page.locator('main a[href*="/actions/runs/"]').first())
      await page.waitForURL(/\/actions\/runs\/\d+/)
      await h.hydrated()
      await h.say('Two test jobs from a matrix, then a build that needs both. Every step keeps its log.')
      await h.click(page.getByText('Unit tests', { exact: true }))
      await h.pause(2500)
      await h.say('Run workflow starts one by hand, on any branch, with the workflow\'s inputs.')
      await h.click(page.getByRole('link', { name: 'CI', exact: true }))
      await page.waitForURL(/\/actions\?/)
      await h.hydrated()
      await h.click(page.getByRole('button', { name: 'Run CI' }))
      await h.type(h.field('channel', h.dialog()), 'production', { delay: 70, clear: true })
      await h.click(h.dialog().getByRole('button', { name: 'Run', exact: true }))
      await page.waitForURL(/\/actions\/runs\/\d+/)
      await h.hydrated()
      const number = Number(page.url().match(/runs\/(\d+)/)[1])
      await h.say('A runner takes the jobs at once, and their logs come in live.')
      await h.skip(() => page.getByText('Unit tests', { exact: true }).waitFor({ timeout: 180_000 }))
      await h.pause(3000)
      await h.skip(async () => {
        await ciDone(page, repo, number, 'test (1)')
        await ciDone(page, repo, number, 'test (2)')
      })
      await h.say('The build: the channel from the input, and the store\'s token, a secret, masked in the log.')
      await h.click(page.getByRole('link', { name: /^build\b/ }))
      await h.skip(() => ciDone(page, repo, number, 'build'))
      const log = page.getByText(/Bearer \*\*\*/)
      if (!await log.isVisible())
        await h.click(page.getByText('Bundle', { exact: true }))
      await h.show(log)
      await h.pause(3000)
      await h.say('Secrets and variables for the workflows are set in the repository\'s settings.')
      await h.go(`/${repo}/settings`)
      await h.show(page.getByText('CI secrets and variables', { exact: true }), { block: 'start' })
      await h.pause(3000)
    })
  },

  async time(b) {
    chapter('12 · Time tracking')
    await scene(b, { name: 'time', role: 'BOB', state: state('bob'), start: '/acme/website/issues/4', setup: async (page, h) => {
      if (!existsSync(state('bob'))) {
        await signIn('bob')(page)
        await h.go('/acme/website/issues/4')
      }
    } }, async (page, h) => {
      await h.say('Bob, a developer at Acme. His stopwatch has been running on this issue; it shows in the header on every page.', 1000)
      await h.hover(page.locator('header').first().getByText(/\d+:\d\d:\d\d/).first())
      await h.pause(1800)
      await h.say('Stop it, and the time goes on the issue: spent against the estimate, per person.')
      await h.click(page.getByRole('button', { name: /^Stop · / }))
      await h.pause(2200)
      await h.say('Time added by hand: from–to, or just how long, with a note.')
      await h.click(page.getByRole('button', { name: 'Add time worked' }))
      await h.type(h.field('Or how long'), '45m', { delay: 90 })
      await h.type(h.field('What was done (optional)'), 'Lighthouse report for the client', { delay: 30 })
      await h.click(h.dialog().getByRole('button', { name: 'Save' }))
      await h.pause(2000)
    })
    await scene(b, { name: 'time-report', role: 'BOB', state: state('bob'), start: '/time' }, async (page, h) => {
      await h.say('The report covers every repository he works on: by person, issue, repository or day.', 2200)
      await h.click(page.getByRole('button', { name: 'Issue', exact: true }))
      await h.pause(1800)
      await h.click(page.getByRole('button', { name: 'Day', exact: true }))
      await h.pause(1800)
      await h.say('This week, last month, a year, or any dates. An hourly rate turns it into an invoice; CSV for the rest.')
      await h.click(page.getByText('Last month', { exact: true }))
      await h.click(page.getByRole('button', { name: 'Person', exact: true }))
      await h.type(page.getByRole('textbox', { name: 'Hourly rate' }), '45', { delay: 120 })
      await h.pause(1500)
      await h.hover(page.getByRole('button', { name: 'CSV' }))
      await h.pause(1800)
    })
  },

  async notifications(b) {
    chapter('13 · Notifications')
    await scene(b, { name: 'notifications', role: 'CAROL', state: state('carol'), start: '/', setup: async (page, h) => {
      if (!existsSync(state('carol'))) {
        await signIn('carol')(page)
        await h.go('/')
      }
    } }, async (page, h) => {
      await h.say('Carol\'s bell: one notification per issue, for what she wrote, is on, was mentioned in, or watches. By email too.', 1000)
      await h.click(page.getByRole('link', { name: 'Notifications' }).first())
      await page.waitForURL(/\/notifications/)
      await h.hydrated()
      await h.pause(2500)
      await h.say('Alice mentioned her. Opening it marks it read.')
      await h.click(page.getByRole('link', { name: /#25 Contact form/ }))
      await page.waitForURL(/\/issues\/25/)
      await h.hydrated()
      await h.type(page.getByRole('textbox', { name: 'Leave a comment' }), 'Port 587 with STARTTLS. I\'ll put the login in the vault.', { delay: 30 })
      await h.key('Control+Enter')
      await h.pause(2500)
    })
  },

  async repoSettings(b) {
    chapter('14 · Repository settings, mirrors, webhooks')
    await scene(b, { name: 'repo-settings', role: 'ALICE', state: state('alice'), start: '/acme/website/settings' }, async (page, h) => {
      await h.say('Repository settings: description, topics, private or public.', 300)
      await h.click(h.box('Topics'))
      await page.keyboard.type('nuxt', { delay: 90 })
      await page.keyboard.press('Enter')
      await page.keyboard.type('tailwind', { delay: 90 })
      await page.keyboard.press('Enter')
      await h.click(page.getByRole('button', { name: 'Save', exact: true }).first())
      await h.pause(1200)
      await h.say('Collaborators: people from outside the organization, each with a role here.')
      await h.click(h.box('Person'))
      await page.keyboard.type('fra', { delay: 120 })
      await h.click(h.option('frank', false))
      await h.choose('Role', 'Read', { exact: false })
      await h.click(page.getByRole('button', { name: 'Add', exact: true }))
      await h.pause(1500)
      await h.say('Push mirrors: a copy on GitHub or GitLab gets every branch and tag seconds after they change here.')
      await h.show(page.getByText('Push mirrors', { exact: true }), { block: 'start' })
      await h.pause(3000)
      await h.say('Protected branches: who may push, who may merge, approvals and checks needed. Patterns like release/* too.')
      await h.click(page.getByRole('button', { name: 'Edit main' }))
      await h.pause(3000)
      await h.say('Webhooks: GitHub\'s format for CI servers, or Slack and Discord. Every delivery is kept, and can go again.')
      await h.click(page.getByRole('button', { name: 'Deliveries' }).nth(1))
      await h.pause(800)
      await h.click(page.locator('.expansion-panel-title').first())
      await h.pause(3500)
    })
    await scene(b, { name: 'chat', role: 'KOVA', setup: page => chatPage(page, chat) }, async (page, h) => {
      await h.say('What the team\'s Discord channel got from that webhook while all of this happened.', 800)
      for (let i = 0; i < chat.length; i++) {
        await page.evaluate(i => window.__chat(i), i)
        await h.pause(650)
      }
      await h.pause(2500)
    })
  },

  async newRepo(b) {
    chapter('15 · Organizations, teams, new repositories, migrations')
    await scene(b, { name: 'org', role: 'ALICE', state: state('alice'), start: '/acme' }, async (page, h) => {
      await h.say('Acme Studio is an organization: repositories, a board, and members who are owners or members.', 2000)
      await h.click(tab(page, 'Members'))
      await h.pause(2200)
      await h.say('Teams give a group of people a role in all of Acme\'s repositories, or in the ones picked for them.')
      await h.click(tab(page, 'Teams'))
      await h.pause(1200)
      await h.click(page.getByRole('button', { name: 'New team' }))
      await h.type(h.field('Name', h.dialog()), 'Design', { delay: 80 })
      await h.choose('Role', 'Read', { scope: h.dialog(), exact: false })
      await h.click(h.box('People', h.dialog()))
      await page.keyboard.type('ha', { delay: 120 })
      await h.click(h.option('hana'))
      await page.keyboard.press('Escape')
      await h.click(h.dialog().getByRole('button', { name: 'Save' }))
      await h.pause(2500)
      await h.say('A new repository, for the organization or herself, public or private, with a README to clone right away.')
      await h.click(page.getByRole('button', { name: 'Create' }))
      await h.click(page.locator(':is(.dialog[open], :popover-open)').getByRole('link', { name: 'New repository' }))
      await page.waitForURL(/\/new/)
      await h.hydrated()
      await h.choose('Owner', 'acme')
      await h.type(h.field('Repository name'), 'landing-page', { delay: 60 })
      await h.type(h.field('Description (optional)'), 'The spring campaign\'s landing page', { delay: 25 })
      await h.click(page.getByRole('radio', { name: /^Private/ }))
      await h.click(page.getByRole('button', { name: 'Create repository' }))
      await page.waitForURL(/\/acme\/landing-page/)
      await h.hydrated()
      await h.pause(2500)
      await h.say('Or import one from any git URL: once, or as a mirror that fetches every hour.')
      await h.go('/new')
      await h.click(page.getByRole('button', { name: 'Import from a URL' }))
      await h.pause(600)
      await h.type(page.getByRole('textbox').first(), 'https://github.com/acme/old-website.git', { delay: 30 })
      await h.pause(2000)
      await h.say('Moving in? Migrate brings repositories over with their issues, pull requests, reviews, releases and wiki.')
      await h.click(page.getByRole('link', { name: /migrate from GitHub/ }))
      await page.waitForURL(/\/new\/migrate/)
      await h.hydrated()
      await h.pause(1200)
      await h.say('From GitHub, GitLab, Gitea or Forgejo, with a token that never leaves memory. Issues keep their numbers.')
      for (const name of ['GitLab', 'Gitea or Forgejo'])
        await h.click(page.getByRole('button', { name, exact: true }), { pause: 1400 })
      await h.pause(1500)
    })
  },

  async admin(b) {
    chapter('16 · Site administration')
    await scene(b, { name: 'admin', role: 'MIRA', state: state('mira'), start: '/', setup: async (page, h) => {
      await signIn('mira')(page)
      await h.go('/admin')
    } }, async (page, h) => {
      await h.say('Mira runs the server. Branding: the site\'s name, logo and theme, for everyone, previewed as she picks.', 1500)
      for (const name of ['Forest', 'Catppuccin', 'Solarized', 'Kova'])
        await h.click(page.getByRole('radio', { name, exact: true }), { pause: 1300 })
      await h.say('A theme from one colour, and every colour of it by hand, light and dark.')
      await h.scroll(450, 2500)
      await h.top()
      await h.say('Users: two-factor, admins, and accounts turned off when someone leaves. Their work and tracked time stay.')
      await h.click(tab(page, 'Users'))
      await h.pause(2200)
      await h.click(page.getByRole('button', { name: 'ivan: more' }))
      await h.pause(1800)
      await page.keyboard.press('Escape')
      await h.say('Invites by email: a link for seven days, even while sign-up is closed.')
      await h.type(h.field('Email').first(), 'new.designer@demo.test', { delay: 30 })
      await h.click(page.getByRole('button', { name: 'Invite', exact: true }))
      await h.pause(2500)
      await h.click(h.dialog().getByRole('button', { name: 'Done' }))
      await h.say('Storage: every repository by size, git gc with a click. git maintenance also runs every six hours.')
      await h.click(tab(page, 'Repositories'))
      await h.pause(1500)
      await h.click(page.getByRole('button', { name: 'Optimize' }).first())
      await h.pause(2500)
      await h.say('Runners for CI: a docker run line starts one on any machine. Preferred, normal or fallback, as each should be used.')
      await h.click(tab(page, 'Runners'))
      await h.pause(4500)
    })
  },

  // ─── what's new: the most voted requests on Gitea's, GitLab's and Forgejo's trackers ───

  async subgroups(b) {
    chapter('17 · Subgroups')
    await scene(b, { name: 'subgroups', role: 'ALICE', setup: async (page, h) => {
      await signIn('alice')(page)
      await h.go('/acme')
    } }, async (page, h) => {
      await h.say('New: subgroups, organizations inside organizations, as on GitLab. Gitea\'s most voted request.', 2500)
      await h.say('Acme keeps its client sites in one of their own.')
      await h.click(page.getByRole('link', { name: /Client sites/ }).first())
      await page.waitForURL(/\/acme\/clients$/)
      await h.hydrated()
      await h.pause(1500)
      await h.say('Acme\'s members keep their roles here, marked "via acme". Frank, a freelancer, is in this subgroup only.')
      await h.click(tab(page, 'Members'))
      await h.pause(3000)
      await h.click(tab(page, 'Repositories'))
      await h.say('Its repositories live at acme/clients/…: in URLs, clone addresses and on disk.')
      await h.click(page.getByRole('link', { name: /^bistro-lipa/ }))
      await page.waitForURL(/\/acme\/clients\/bistro-lipa$/)
      await h.hydrated()
      await h.pause(1500)
      await h.click(page.getByRole('button', { name: 'Clone' }))
      await h.pause(2500)
      await page.keyboard.press('Escape')
      await h.say('They nest as deep as needed. Renaming or moving one takes its repositories along.')
      await h.click(page.getByRole('link', { name: 'clients', exact: true }).first())
      await page.waitForURL(/\/acme\/clients$/)
      await h.hydrated()
      await h.click(page.getByRole('link', { name: 'New subgroup' }))
      await page.waitForURL(/\/orgs\/new/)
      await h.hydrated()
      await h.type(h.field('Name'), 'archive', { delay: 80 })
      await h.type(h.field('Display name (optional)'), 'Finished projects', { delay: 40 })
      await h.click(page.getByRole('button', { name: 'Create subgroup' }))
      await page.waitForURL(/\/acme\/clients\/archive$/)
      await h.hydrated()
      await h.pause(2500)
    })
  },

  async issueTools(b) {
    chapter('18 · Issues: branches, confidential, repeating, moving')
    const open = async (page, title, extra = {}) => (await (await page.request.post(`${BASE}/api/repos/acme/website/issues`, { data: { title, ...extra } })).json()).number
    await scene(b, { name: 'issue-menu', role: 'ALICE', setup: async (page, h) => {
      await signIn('alice')(page)
      facts.issue ??= await open(page, 'Contact form: send the visitor a copy of their message')
      facts.deps = await open(page, 'Update dependencies and read the audit', { body: '`pnpm update`, then `pnpm audit`; fix or note what it finds.' })
      saveFacts()
      await h.go(`/acme/website/issues/${facts.issue}`)
    } }, async (page, h) => {
      await h.say('Less common actions wait in an issue\'s ⋯ menu, out of the way until someone needs them.', 1500)
      await h.click(page.getByRole('button', { name: 'More' }))
      await h.pause(2000)
      await h.say('A branch for the issue, named after it and listed on it.')
      await h.click(h.option('Create a branch'))
      await h.pause(1200)
      await h.click(h.dialog().getByRole('button', { name: 'Create' }))
      await h.pause(2500)
      await h.say('Repeating issues: a copy opens every day, week or month.')
      await h.go(`/acme/website/issues/${facts.deps}`)
      await h.click(page.getByRole('button', { name: 'More' }))
      await h.click(h.option('Repeat…'))
      await h.pause(800)
      await h.choose('How often', 'Every month')
      await h.pause(600)
      await h.click(h.dialog().getByRole('button', { name: 'Save' }))
      await h.pause(2500)
    })
    await scene(b, { name: 'confidential', role: 'ALICE', setup: async (page, h) => {
      await signIn('alice')(page)
      facts.misfiled = await open(page, 'Booking screen: show the price before confirming')
      saveFacts()
      await h.go('/acme/website/issues/new')
    } }, async (page, h) => {
      await h.say('A security report on a public repository? Confidential: only its author, the people on it and those who can write see it.', 300)
      await h.type(h.field('Title'), 'Contact form lets anyone add mail headers', { delay: 30 })
      await h.type(page.getByRole('textbox', { name: /^Markdown:/ }), 'A newline in the name field ends up in the email\'s headers.', { delay: 15 })
      await h.click(page.getByRole('checkbox', { name: 'Confidential' }))
      await h.pause(800)
      await h.click(page.getByRole('button', { name: 'Open issue' }))
      await page.waitForURL(/\/issues\/\d+$/)
      await h.hydrated()
      await h.pause(2500)
      await h.say('Filed in the wrong repository? Move it: a copy with its comments and time opens there, this one links to it.')
      await h.go(`/acme/website/issues/${facts.misfiled}`)
      await h.click(page.getByRole('button', { name: 'More' }))
      await h.click(h.option('Move to another repository'))
      await h.pause(800)
      // The list opens by itself (the field has the focus).
      await h.click(h.option('acme/mobile-app'))
      await h.click(h.dialog().getByRole('button', { name: 'Move' }))
      await page.waitForURL(/\/acme\/mobile-app\/issues\/\d+$/)
      await h.hydrated()
      await h.pause(3000)
    })
  },

  async reviewMore(b) {
    chapter('19 · Reviews on several lines, conflicts, reverts')
    await scene(b, { name: 'multi-line', role: 'ALICE', setup: async (page, h) => {
      await signIn('alice')(page)
      await h.go('/acme/website/pulls')
      const href = await page.getByRole('link', { name: /^Blog: list and post pages/ }).first().getAttribute('href')
      facts.blog = Number(href.match(/(\d+)$/)[1])
      saveFacts()
      await h.go(`/acme/website/pull/${facts.blog}?tab=files`)
    } }, async (page, h) => {
      await h.say('Drag the gutter\'s + over several lines: one comment on all of them.', 1500)
      // The list page's heading and links (pages/blog/index.vue), found by their text.
      const line = text => page.locator('[data-line-index]').filter({ hasText: text }).last()
      await h.click(page.getByRole('treeitem', { name: 'index.vue' }).first())
      await h.pause(800)
      await h.hover(line('<h1>Blog</h1>'))
      await h.pause(400)
      await h.drag(page.locator('[data-utility-button]').filter({ visible: true }).first(), line('nuxt-link v-for'), { at: { x: 0.5, y: 0.5 }, hold: 150, slow: 3 })
      await h.pause(800)
      await h.say('A suggestion replaces all of those lines when it\'s applied.')
      await h.click(page.getByRole('textbox', { name: /Comment on lines/ }), { pause: 100 })
      await page.keyboard.type('Shorter, with a heading for each post:\n```suggestion\n    <h1>Blog</h1>\n    <nuxt-link v-for="p in posts" :key="p.path" :to="p.path"><h2>{{ p.title }}</h2></nuxt-link>\n```', { delay: 15 })
      await h.pause(600)
      await h.click(page.getByRole('button', { name: 'Add single comment' }))
      await h.pause(2500)
    })
    await scene(b, { name: 'conflicts', role: 'ALICE', setup: async (page, h) => {
      await signIn('alice')(page)
      facts.conflict ??= await conflicting()
      saveFacts()
      await h.go(`/acme/website/pull/${facts.conflict}`)
    } }, async (page, h) => {
      await h.say('Bob added opening hours to the footer, where main now has the phone number. They conflict.', 1500)
      await h.click(tab(page, 'Conflicts'))
      await h.pause(1500)
      await h.say('Settled right here: each conflict keeps one side, the other, or both. A merge commit goes onto his branch.')
      await h.click(page.getByRole('button', { name: 'Accept both' }).first())
      await h.pause(1500)
      await h.click(page.getByRole('button', { name: 'Commit the merge' }))
      await h.pause(3000)
    })
    await scene(b, { name: 'revert', role: 'ALICE', setup: async (page, h) => {
      await signIn('alice')(page)
      await h.go('/acme/website/pulls?state=closed')
    } }, async (page, h) => {
      await h.say('Changed your mind about a merged pull request? Revert opens a new one that undoes it.', 1500)
      await h.click(page.getByRole('link', { name: /^Case studies page/ }).first())
      await page.waitForURL(/\/pull\/\d+$/)
      await h.hydrated()
      await h.show(page.getByRole('button', { name: 'Revert' }))
      await h.pause(1200)
      await h.click(page.getByRole('button', { name: 'Revert' }))
      await page.waitForURL(u => /\/pull\/\d+$/.test(u.pathname) && !u.pathname.endsWith('/pull/1'))
      await h.hydrated()
      await h.pause(1500)
      await h.click(tab(page, 'Files changed'))
      await h.pause(3000)
    })
  },

  async pinsSnippets(b) {
    chapter('20 · Pinned repositories, activity, snippets')
    await scene(b, { name: 'pins', role: 'ALICE', setup: async (page, h) => {
      await signIn('alice')(page)
      await h.go('/alice')
    } }, async (page, h) => {
      await h.say('Pin the repositories that matter to the top of a profile or an organization.', 1000)
      await h.click(page.getByRole('button', { name: 'Pin repositories' }))
      await h.pause(600)
      await h.click(h.box('Repositories', h.dialog()))
      for (const r of ['acme/kova', 'acme/website', 'alice/dotfiles'])
        await h.click(h.option(r))
      await page.keyboard.press('Escape')
      await h.click(h.dialog().getByRole('button', { name: 'Save' }))
      await h.pause(2500)
      await h.say('Under them, her activity: what she pushed, opened, reviewed and merged, where you may see it.')
      await h.click(tab(page, 'Activity'))
      await h.pause(3000)
    })
    await scene(b, { name: 'snippets', role: 'ALICE', setup: async (page, h) => {
      await signIn('alice')(page)
      await h.go('/alice')
    } }, async (page, h) => {
      await h.say('Snippets: a few files that don\'t need a repository, with their own history, cloned like one.', 1000)
      await h.click(page.getByRole('button', { name: 'Create' }))
      await h.click(page.locator(':is(.dialog[open], :popover-open)').getByRole('link', { name: 'New snippet' }))
      await page.waitForURL(/\/snippets\/new/)
      await h.hydrated()
      await h.type(h.field('Title'), 'Backup the Kova volume', { delay: 40 })
      await h.type(page.getByRole('textbox', { name: 'File name' }), 'backup.sh', { delay: 60, clear: true })
      await h.pause(600)
      await h.click(page.locator('[data-line]').first(), { pause: 100 })
      await page.keyboard.type('#!/bin/sh\nset -e\ndocker compose exec kova sqlite3 /data/app.db ".backup /data/app.db.bak"\ntar czf "kova-$(date +%F).tgz" -C /srv kova-data', { delay: 18 })
      await h.pause(800)
      await h.click(page.getByRole('button', { name: 'Create snippet' }))
      await page.waitForURL(/\/snippets\/\d+$/)
      await h.hydrated()
      await h.pause(3000)
    })
  },

  async wiki(b) {
    chapter('21 · The wiki: folders, search, files')
    await scene(b, { name: 'wiki', role: 'ALICE', setup: async (page, h) => {
      await signIn('alice')(page)
      await h.go('/acme/website/wiki')
    } }, async (page, h) => {
      await h.say('The wiki: pages in folders, a search across them, files kept in the wiki\'s own git repository.', 2000)
      await h.click(page.getByRole('link', { name: 'Deploy', exact: true }))
      await page.waitForURL(/\/wiki\/Guides\/Deploy/)
      await h.hydrated()
      await h.pause(1500)
      await h.type(page.getByRole('textbox', { name: 'Search the wiki' }), 'safari', { delay: 110 })
      await page.waitForURL(/q=safari/)
      await h.pause(2500)
      await h.click(page.getByRole('link', { name: /Browser support/ }).first())
      await page.waitForURL(/\/wiki\/Guides\/Browser-support/)
      await h.hydrated()
      await h.say('Drop or attach any file while editing: it\'s committed into the wiki and linked from the page.')
      await h.click(page.getByRole('button', { name: 'Edit' }))
      await h.pause(800)
      await h.click(page.getByRole('textbox', { name: /^Write in markdown/ }), { pause: 100 })
      await page.keyboard.press('Control+End')
      await page.keyboard.type('\n\nThe test matrix: ', { delay: 30 })
      await page.locator('input[type=file]').setInputFiles({ name: 'browser-matrix.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4 demo') })
      await h.pause(2000)
      await h.click(page.getByRole('button', { name: 'Save page' }))
      await h.pause(3000)
    })
  },

  async following(b) {
    chapter('22 · Following, push notifications, access tokens')
    await scene(b, { name: 'following', role: 'ALICE', setup: async (page, h) => {
      await signIn('alice')(page)
      await h.go('/notifications?view=subscriptions')
    } }, async (page, h) => {
      await h.say('Following: the repositories you watch and the issues you hear of. Unsubscribe from any; mentions still reach you.', 3500)
      await h.say('Notifications can also pop up on each device that asks, as browser pushes.')
      await h.go('/settings')
      await h.show(page.getByText('Show them on this device'))
      await h.pause(3000)
      await h.say('Access tokens for an organization or a repository: for a script or a CI, not anyone\'s account.')
      await h.go('/acme?tab=settings')
      await h.click(page.getByRole('button', { name: 'Show' }))
      await h.type(page.getByRole('textbox', { name: 'What it\'s for' }), 'deploy', { delay: 70 })
      await h.choose('Role', 'Write')
      await h.click(page.getByRole('button', { name: 'Make token' }))
      await h.pause(3500)
    })
  },

  async phone(b) {
    chapter('23 · On a phone')
    await scene(b, { name: 'phone', role: 'ALICE', state: state('alice'), setup: page => phonePage(page) }, async (page, h) => {
      const left = page.frameLocator('#left')
      const right = page.frameLocator('#right')
      await h.say('On a phone: a bottom bar, compact pages, the board a column at a time. It installs as an app.', 1500)
      await right.locator('.overflow-x-auto').first().evaluate(e => e.scrollBy({ left: 330, behavior: 'smooth' }))
      await h.pause(1500)
      await right.locator('.overflow-x-auto').first().evaluate(e => e.scrollBy({ left: 330, behavior: 'smooth' }))
      await h.pause(1200)
      await h.click(left.getByRole('link', { name: 'Issues' }).last())
      await h.pause(1800)
      await h.click(left.getByRole('link', { name: /Email notifications/ }).first())
      await h.pause(2500)
      await h.click(left.getByRole('link', { name: 'Time' }).last())
      await h.pause(2500)
    })
  },

  async outro(b) {
    chapter('The end')
    await card(b, {
      kicker: 'Kova · self-hosted · AGPL-3.0',
      title: 'Thanks for watching',
      subtitle: '1 · Code, history, search and blame on plain git repositories, with LFS\n2 · Pull requests with review, suggestions and conflicts settled; CI on your own runners\n3 · Issues, kanban boards and time tracking with reports\n4 · Subgroups, teams, confidential and repeating issues, snippets; migrations from GitHub, GitLab, Gitea, Forgejo\n5 · One Node process, one SQLite file, one container to run; an API and an MCP server for assistants',
      ms: 9000,
    })
  },
}

const names = Object.keys(scenes)
const from = names.indexOf(process.env.FROM ?? names[0])
const to = names.indexOf(process.env.TO ?? names.at(-1))
if (from === -1 || to === -1)
  throw new Error(`scenes: ${names.join(', ')}`)
await prepare()
const browser = await launch()
try {
  for (const name of names.slice(from, to + 1)) {
    console.log(name)
    setScene(name)
    await scenes[name](browser)
  }
}
finally {
  await browser.close()
  spawnSync('docker', ['stop', RUNNER])
  receiver.close()
  receiver.closeAllConnections()
}
await finish()
