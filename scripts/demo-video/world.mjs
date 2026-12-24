// What the films' recordings share (tour.mjs, journey.mjs): signing in, commits from outside, real CI on a runner in
// Docker, alice's laptop with its key and terminal, pictures drawn once.
import { Buffer } from 'node:buffer'
import { execFileSync, spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { request } from 'playwright-core'
import { BASE, OUT, sleep } from './lib.mjs'

export const STATE = `${OUT}state/`
mkdirSync(STATE, { recursive: true })
export const PASSWORD = 'demo-password'
export const state = user => `${STATE}${user}.json`

/** Signs in through the API before the recording (no login page in every scene). */
export function signIn(user) {
  return async page => {
    const r = await page.request.post(`${BASE}/api/auth/login`, { data: { login: user, password: PASSWORD } })
    if (!r.ok())
      throw new Error(`sign-in ${user}: ${r.status()}`)
  }
}
/** A signed-in API client; its session is kept, since sign-ins are limited. */
export async function as(user) {
  const file = `${STATE}${user}.json`
  const api = await request.newContext({ baseURL: BASE, storageState: existsSync(file) ? file : undefined })
  if (!existsSync(file)) {
    const r = await api.post('/api/auth/login', { data: { login: user, password: PASSWORD } })
    if (!r.ok())
      throw new Error(`sign-in ${user}: ${r.status()}`)
    await api.storageState({ path: file })
  }
  return {
    api,
    async call(method, path, data) {
      const r = await api.fetch(`/api${path}`, { method, data })
      if (!r.ok())
        throw new Error(`${method} ${path}: ${r.status()} ${await r.text()}`)
      return r.json().catch(() => null)
    },
  }
}

// Facts later scenes need (the issue made in one, say), kept with the sessions so a resumed run has them.
const FACTS = `${STATE}facts.json`
export const facts = existsSync(FACTS) ? JSON.parse(readFileSync(FACTS, 'utf8')) : {}
export const saveFacts = () => writeFileSync(FACTS, JSON.stringify(facts, null, 2))
export const WORK = new URL('./.work/', import.meta.url).pathname
export const NAMES = { alice: 'Alice Kranjc', bob: 'Bob Zupan', carol: 'Carol Horvat' }

/** A commit onto a branch of a repo on disk, from outside Kova: fetch runs no hooks, so it makes no events or CI runs. */
export function commitInto(repo, { branch = 'main', from = 'origin/main', files, message, who }) {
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

// ─── CI: acme/mobile-app's workflow, and a runner for it ───

// What the app's CI runs: real tests (node --test, split in two by the matrix) and a bundle step that uses a secret.
export const CI_FILES = {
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
export const RUNNER = 'kova-tour-runner'
const CI_IMAGE = 'kova-tour-ci'
const docker = (...args) => execFileSync('docker', args, { encoding: 'utf8' })
export async function startRunner(mira) {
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
export async function ciDone(page, repo, number, job) {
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

// ─── alice's laptop: an SSH key, a profile picture, a terminal ───

export const KEY = `${STATE}id_ed25519`
export async function keygen() {
  if (!existsSync(KEY))
    execFileSync('ssh-keygen', ['-q', '-t', 'ed25519', '-N', '', '-C', 'alice@laptop', '-f', KEY])
}

/** The booking screen's design, for Git LFS: a mock-up drawn once. */
export async function drawDesign(browser) {
  const file = `${STATE}booking-screen.png`
  if (existsSync(file))
    return file
  const page = await browser.newPage({ viewport: { width: 900, height: 900 }, deviceScaleFactor: 2 })
  const slot = (y, time, free) => `<rect x="24" y="${y}" width="342" height="64" rx="16" fill="${free ? '#fff' : '#eef1f6'}" stroke="#d6dbe5"/>
    <text x="48" y="${y + 40}" font-size="20" font-weight="600" fill="${free ? '#1b2333' : '#98a1b3'}">${time}</text>
    <text x="342" y="${y + 40}" font-size="16" text-anchor="end" fill="${free ? '#2f6bdb' : '#98a1b3'}">${free ? 'Free' : 'Booked'}</text>`
  await page.setContent(`<body style="margin:0"><svg id="d" width="390" height="844" viewBox="0 0 390 844" xmlns="http://www.w3.org/2000/svg" font-family="Inter, system-ui, sans-serif">
    <rect width="390" height="844" fill="#f6f7fb"/><rect width="390" height="190" fill="#2f6bdb"/>
    <text x="24" y="96" font-size="15" fill="#cfe0ff">Bistro Lipa · Friday 8 January</text>
    <text x="24" y="140" font-size="32" font-weight="700" fill="#fff">Book a table</text>
    ${[['12:00', false], ['12:30', true], ['13:00', true], ['13:30', false], ['18:00', true], ['18:30', true], ['19:00', false]].map(([t, f], i) => slot(220 + i * 80, t, f)).join('')}
    <rect x="24" y="764" width="342" height="56" rx="28" fill="#ff8a3d"/><text x="195" y="799" font-size="18" font-weight="700" fill="#fff" text-anchor="middle">Confirm 12:30 · 2 people</text>
  </svg></body>`)
  await page.locator('#d').screenshot({ path: file })
  await page.close()
  return file
}

/** Faces for the demo's people, drawn: skin, hair and a background each. */
const FACES = {
  alice: ['#ffb27a', '#f2c9a5', '#5b2f1d', 'long'],
  bob: ['#7fb2ff', '#e8b48c', '#2b2b33', 'short'],
  carol: ['#ff8fb0', '#8d5a3b', '#1d1512', 'bun'],
  dave: ['#9bd8a4', '#f0c7a0', '#c98a3c', 'beard'],
  erin: ['#c6a4ff', '#f6d3b8', '#b4412c', 'long'],
  frank: ['#ffd36b', '#c98f65', '#3a2a20', 'bald'],
  gregor: ['#6fd3d8', '#f1cba9', '#6b4a2f', 'beard'],
  hana: ['#ffa6a0', '#f3d2b3', '#15161c', 'bob'],
  jana: ['#a9c6ff', '#e6b28a', '#e0b25a', 'bun'],
  mira: ['#b9e07a', '#f4d0b0', '#3c2233', 'bob'],
}
function face([bg, skin, hair, cut]) {
  const back = {
    long: `<path d="M70 118c0-46 26-74 58-74s58 28 58 74v66c0 14-12 20-24 20H94c-12 0-24-6-24-20z" fill="${hair}"/>`,
    bob: `<path d="M68 124c0-50 26-78 60-78s60 28 60 78v28c0 10-8 14-16 14H84c-8 0-16-4-16-14z" fill="${hair}"/>`,
    bun: `<circle cx="128" cy="42" r="24" fill="${hair}"/><path d="M76 122c0-46 22-70 52-70s52 24 52 70z" fill="${hair}"/>`,
  }[cut] ?? ''
  const front = {
    short: `<path d="M82 112c-6-44 18-64 48-64s50 20 44 64c-8-22-22-30-46-30s-38 8-46 30z" fill="${hair}"/>`,
    beard: `<path d="M82 108c-4-40 18-58 46-58s50 18 46 58c-8-20-22-26-46-26s-38 6-46 26z" fill="${hair}"/><path d="M84 130c4 44 24 56 44 56s40-12 44-56c-8 16-20 20-44 20s-36-4-44-20z" fill="${hair}"/>`,
    bald: `<path d="M84 124c0 10 2 16 4 22M172 124c0 10-2 16-4 22" stroke="${hair}" stroke-width="7" stroke-linecap="round" fill="none"/>`,
    long: `<path d="M84 116c0-34 18-54 44-54s44 20 44 54c-14-10-30-26-36-40-8 18-28 34-52 40z" fill="${hair}"/>`,
    bob: `<path d="M82 118c-2-38 18-58 46-58s48 20 46 58c-6-16-12-24-20-28-18 6-46 6-60 2-6 6-10 14-12 26z" fill="${hair}"/>`,
    bun: `<path d="M84 112c-2-34 18-52 44-52s46 18 44 52c-10-18-24-26-44-26s-34 8-44 26z" fill="${hair}"/>`,
  }[cut]
  return `<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256" viewBox="0 0 256 256"><rect width="256" height="256" fill="${bg}"/>
    ${back}<path d="M44 256c4-46 38-62 84-62s80 16 84 62z" fill="#26365e"/><path d="M108 166h40v32c0 14-40 14-40 0z" fill="${skin}"/><path d="M108 172c8 10 32 10 40 0v10c-10 10-30 10-40 0z" fill="#0002"/>
    <ellipse cx="128" cy="126" rx="45" ry="54" fill="${skin}"/>${front}
    <circle cx="111" cy="126" r="5" fill="#22242e"/><circle cx="145" cy="126" r="5" fill="#22242e"/><path d="M114 150c8 8 20 8 28 0" stroke="${cut === 'beard' ? '#fff' : '#22242e'}" stroke-width="4" stroke-linecap="round" fill="none"/></svg>`
}

/** A picture two pull requests can disagree about: the app's booking screen, `after` in the new colours. */
export async function drawScreen(browser, after) {
  const p = await browser.newPage({ viewport: { width: 960, height: 540 }, deviceScaleFactor: 1 })
  const [ground, bar, ink, soft, accent, r] = after ? ['#101728', '#2f6bdb', '#f3f6ff', '#1b2540', '#ff8a3d', 16] : ['#e9e9e4', '#77807a', '#2c302d', '#ffffff', '#5d7f68', 2]
  const slots = ['12:00', '12:30', '13:00', '18:00', '18:30', '19:00', '19:30', '20:00']
  await p.setContent(`<body style="margin:0;background:${ground};color:${ink};font-family:Inter,system-ui,sans-serif">
    <div style="height:150px;background:${bar};color:#fff;padding:34px 44px;box-sizing:border-box"><div style="font-size:18px;opacity:.8">Bistro Lipa · Friday</div><div style="font-size:44px;font-weight:800">Book a table</div></div>
    <div style="display:grid;grid-template-columns:repeat(4,1fr);gap:18px;padding:30px 44px">${slots.map((s, i) => `<div style="background:${i === 5 ? accent : soft};color:${i === 5 ? '#fff' : ink};border-radius:${r}px;padding:22px 24px;font-size:26px;font-weight:700">${s}<div style="font-size:15px;font-weight:500;opacity:.7">${i % 3 === 1 ? 'Booked' : 'Free'}</div></div>`).join('')}</div>
    <div style="margin:0 44px;background:${accent};color:#fff;border-radius:${after ? 40 : 2}px;padding:20px;text-align:center;font-size:24px;font-weight:800">Confirm 19:00 · 2 people</div></body>`)
  const png = await p.screenshot({ type: 'png' })
  await p.close()
  return png
}

/** Everyone's face as their picture, but for whoever uploads their own on camera. */
export async function drawFaces(browser, but = []) {
  const p = await browser.newPage({ viewport: { width: 256, height: 256 }, deviceScaleFactor: 1 })
  for (const [user, look] of Object.entries(FACES)) {
    await p.setContent(`<body style="margin:0">${face(look)}</body>`)
    const buffer = await p.screenshot({ clip: { x: 0, y: 0, width: 256, height: 256 } })
    writeFileSync(`${STATE}${user}.png`, buffer)
    if (but.includes(user))
      continue
    const { api } = await as(user)
    const r = await api.post('/api/me/avatar', { multipart: { avatar: { name: 'me.png', mimeType: 'image/png', buffer: Buffer.from(buffer) } } })
    if (!r.ok())
      throw new Error(`avatar ${user}: ${r.status()} ${await r.text()}`)
  }
  await p.close()
}

/** acme/kova is this repository, on whatever branch it was cloned from: in a film that's main. */
export function kovaOnMain() {
  const git = (...args) => execFileSync('git', ['-C', `${WORK}data/repos/acme/kova.git`, ...args], { encoding: 'utf8' }).trim()
  const branch = git('symbolic-ref', '--short', 'HEAD')
  if (branch !== 'main')
    git('branch', '-M', branch, 'main')
}

/** git's colours as HTML. */
export function ansi(text) {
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
export function terminal(page, h, dir) {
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
