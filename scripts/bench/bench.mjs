// Kova next to Gitea, Forgejo and GitLab on one machine: the same repository pushed into each, then the same pages,
// clones and load. One forge runs at a time, from an empty volume. Results go into results.json (merged, so one forge
// can be measured again on its own), which app/pages/compare.vue shows; screenshots of every page into .work/shots.
//
//   git clone --bare https://github.com/git/git.git /some/where/git.git
//   docker build -t kova:bench .
//   REPO=/some/where/git.git node scripts/bench/bench.mjs [kova gitea forgejo gitlab gitlab-lite]
//
// ONLY=pages measures just the pages again (their HTML, and in the browser), and keeps the rest of results.json.
//
// Each gets four whole cores, 0-3 unless told otherwise. Where a core's two threads are numbered side by side (Intel,
// `lscpu -e`) those are two cores: BENCH_CORES=0,2,4,6 there, and the load on cores of its own (taskset -c 8-19 node …).
// Compare only what one machine measured: a new machine measures all of them again.
//
// Needs Docker (cgroup v2, systemd driver: memory and CPU are read from the container's cgroup, as docker stats does),
// git and Chromium (/usr/bin/chromium or Playwright's).
import { Buffer } from 'node:buffer'
import { execFileSync, spawn } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { cpus, tmpdir, totalmem } from 'node:os'
import { join, resolve } from 'node:path'
import process from 'node:process'
import { chromium } from 'playwright-core'

const HERE = new URL('.', import.meta.url).pathname
const OUT = join(HERE, 'results.json')
const results = existsSync(OUT) ? JSON.parse(readFileSync(OUT, 'utf8')) : { forges: {} }
const SHOTS = join(HERE, '.work/shots')
// Whole: the pushes' own repository borrows its objects by this path.
const REPO = process.env.REPO && resolve(process.env.REPO)
const ONLY_PAGES = process.env.ONLY === 'pages'
const PASS = 'Bench-pass-2026-x'
// A commit with a middling diff (7 files, +73 −18) and a file with a long history for blame.
const COMMIT = '1f8ddba9df4236540ac2ec35bf47f17f028f1f16'
// Our own git config (credential helpers, URL rewrites) stays out of it.
const GIT_ENV = { ...process.env, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1', GIT_TERMINAL_PROMPT: '0' }

const sleep = ms => new Promise(r => setTimeout(r, ms))
const sh = (cmd, args) => execFileSync(cmd, args, { encoding: 'utf8', env: GIT_ENV, stdio: ['ignore', 'pipe', 'pipe'] }).trim()
function median(xs) {
  const s = xs.toSorted((a, b) => a - b)
  const m = s.length >> 1
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2
}
const pct = (xs, p) => xs.toSorted((a, b) => a - b)[Math.min(xs.length - 1, Math.floor(xs.length * p))]
const round = (x, d = 0) => Math.round(x * 10 ** d) / 10 ** d
const mb = bytes => round(bytes / 2 ** 20, 1)
const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a)

/** A child process that leaves the event loop free, so the memory sampler keeps running meanwhile. */
function run(cmd, args) {
  return new Promise((resolve, reject) => {
    const p = spawn(cmd, args, { env: GIT_ENV, stdio: ['ignore', 'ignore', 'pipe'] })
    let err = ''
    p.stderr.on('data', d => err += d)
    p.on('close', code => code ? reject(new Error(`${cmd} ${args[0]}: ${err.trim()}`)) : resolve())
  })
}
async function seconds(fn) {
  const t = performance.now()
  await fn()
  return round((performance.now() - t) / 1000, 2)
}

async function api(url, body, headers = {}, method = body ? 'POST' : 'GET') {
  const r = await fetch(url, { method, headers: { 'content-type': 'application/json', ...headers }, body: body && JSON.stringify(body) })
  if (!r.ok)
    throw new Error(`${method} ${url}: ${r.status} ${await r.text()}`)
  return r.headers.get('content-type')?.includes('json') ? r.json() : r.text()
}

const GITEA_URLS = { home: '', tree: '/src/branch/master/Documentation', file: '/src/branch/master/sequencer.c', commits: '/commits/branch/master', commit: `/commit/${COMMIT}`, blame: '/blame/branch/master/wrapper.c', raw: '/raw/branch/master/sequencer.c' }
const GITLAB_URLS = { home: '', tree: '/-/tree/master/Documentation', file: '/-/blob/master/sequencer.c', commits: '/-/commits/master', commit: `/-/commit/${COMMIT}`, blame: '/-/blame/master/wrapper.c', raw: '/-/raw/master/sequencer.c' }

async function giteaSetup(f) {
  sh('docker', ['exec', '-u', 'git', f.container, f.cli, 'admin', 'user', 'create', '--admin', '--username', 'bench', '--password', PASS, '--email', 'bench@example.com', '--must-change-password=false'])
  const authorization = `Basic ${Buffer.from(`bench:${PASS}`).toString('base64')}`
  await api(`${f.base}/api/v1/user/repos`, { name: 'git', private: false, default_branch: 'master' }, { authorization })
  return { push: `http://bench:${PASS}@localhost:${f.port}/bench/git.git` }
}

async function gitlabSetup(f) {
  const out = sh('docker', ['exec', f.container, 'gitlab-rails', 'runner', `t = User.find_by_username('root').personal_access_tokens.create!(scopes: ['api', 'write_repository'], name: 'bench', expires_at: 30.days.from_now); puts t.token`])
  const headers = { 'private-token': out.split('\n').at(-1) }
  // The raw endpoint's own limit (300 a minute per file) would turn the load test into 429s.
  await api(`${f.base}/api/v4/application/settings?raw_blob_request_limit=0`, undefined, headers, 'PUT')
  const project = await api(`${f.base}/api/v4/projects`, { name: 'git', path: 'git', visibility: 'public' }, headers)
  return {
    push: `http://root:${headers['private-token']}@localhost:${f.port}/root/git.git`,
    afterPush: () => api(`${f.base}/api/v4/projects/${project.id}`, { default_branch: 'master' }, headers, 'PUT'),
    version: async () => (await api(`${f.base}/api/v4/version`, undefined, headers)).version,
  }
}

const FORGES = {
  'kova': {
    name: 'Kova',
    port: 3100,
    ready: '/login',
    data: '/data',
    owner: 'bench',
    // JSON the pages ask for as people click around: the repo, a folder, history, branches and tags.
    api: ['/api/repos/bench/git', '/api/repos/bench/git/view?spec=master/Documentation', '/api/repos/bench/git/commits?spec=master', '/api/repos/bench/git/refs'],
    urls: { home: '', tree: '/tree/master/Documentation', file: '/blob/master/sequencer.c', commits: '/commits/master', commit: `/commit/${COMMIT}`, blame: '/blame/master/wrapper.c', raw: '/raw/master/sequencer.c' },
    async setup(f) {
      const r = await fetch(`${f.base}/api/auth/register`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name: 'bench', email: 'bench@example.com', password: PASS }) })
      if (!r.ok)
        throw new Error(`register: ${r.status} ${await r.text()}`)
      const cookie = r.headers.getSetCookie().map(c => c.split(';')[0]).join('; ')
      const { token } = await api(`${f.base}/api/me/tokens`, { name: 'bench' }, { cookie })
      await api(`${f.base}/api/repos`, { owner: 'bench', name: 'git', private: false, readme: false }, { authorization: `Bearer ${token}` })
      return {
        push: `http://bench:${token}@localhost:${f.port}/bench/git.git`,
        // An empty repo's HEAD is main; the pushed default is master.
        afterPush: () => sh('docker', ['exec', f.container, 'git', '-C', '/data/repos/bench/git.git', 'symbolic-ref', 'HEAD', 'refs/heads/master']),
        version: async () => (await api(`${f.base}/api/health`)).version,
      }
    },
  },
  'gitea': { name: 'Gitea', port: 3101, ready: '/user/login', data: '/data', owner: 'bench', cli: 'gitea', urls: GITEA_URLS, setup: giteaSetup },
  'forgejo': { name: 'Forgejo', port: 3102, ready: '/user/login', data: '/data', owner: 'bench', cli: 'forgejo', urls: GITEA_URLS, setup: giteaSetup },
  'gitlab': { name: 'GitLab CE', port: 3103, ready: '/users/sign_in', data: '/var/opt/gitlab', owner: 'root', urls: GITLAB_URLS, setup: gitlabSetup, slow: true },
  'gitlab-lite': { name: 'GitLab CE, tuned down', port: 3103, ready: '/users/sign_in', data: '/var/opt/gitlab', owner: 'root', urls: GITLAB_URLS, setup: gitlabSetup, slow: true },
}
// An experiment: the same build run by Bun (Dockerfile.bun); not on the comparison page.
FORGES['kova-bun'] = { ...FORGES.kova, name: 'Kova on Bun', port: 3104 }
// The same image with KOVA_WORKERS=4, one per core the container has (server/cluster.mjs).
FORGES['kova-4'] = { ...FORGES.kova, name: 'Kova, 4 workers', port: 3105 }

const compose = (...args) => sh('docker', ['compose', '-f', join(HERE, 'compose.yaml'), ...args])

/** The container's cgroup, read as docker stats does: memory without the page cache the kernel can drop at once. */
function cgroup(container) {
  const dir = `/sys/fs/cgroup/system.slice/docker-${sh('docker', ['inspect', '-f', '{{.Id}}', container])}.scope`
  const read = file => readFileSync(join(dir, file), 'utf8')
  const running = () => existsSync(dir)
  return {
    running,
    mem: () => Number(read('memory.current')) - Number(/^inactive_file (\d+)/m.exec(read('memory.stat'))[1]),
    cpu: () => Number(/^usage_usec (\d+)/m.exec(read('cpu.stat'))[1]),
  }
}

/** Highest memory until the returned function is called. */
function peak(cg) {
  let max = cg.mem()
  // A container that died meanwhile (out of memory) has no cgroup left to read.
  const timer = setInterval(() => cg.running() && (max = Math.max(max, cg.mem())), 200)
  return () => {
    clearInterval(timer)
    return mb(cg.running() ? Math.max(max, cg.mem()) : max)
  }
}

/** Memory (median of a sample a second) and CPU (% of one core) while nothing is asked of it. */
async function idle(cg, secs = 60) {
  const cpu0 = cg.cpu()
  const t0 = performance.now()
  const mem = []
  for (let i = 0; i < secs; i++) {
    mem.push(cg.mem())
    await sleep(1000)
  }
  return { memMB: mb(median(mem)), cpuPct: round((cg.cpu() - cpu0) / 1000 / (performance.now() - t0) * 100, 1) }
}

/** Waits until background work after a push or start (GitLab's Sidekiq) is done: under 5% of a core for 10 s. */
async function settle(cg, maxSecs) {
  const end = performance.now() + maxSecs * 1000
  while (performance.now() < end) {
    const c = cg.cpu()
    await sleep(10_000)
    if ((cg.cpu() - c) / 1e4 / 10 < 5)
      return
  }
}

async function waitReady(url, maxSecs) {
  const end = performance.now() + maxSecs * 1000
  while (performance.now() < end) {
    const ok = await fetch(url, { redirect: 'manual', signal: AbortSignal.timeout(5000) }).then(r => r.status === 200, () => false)
    if (ok)
      return
    await sleep(200)
  }
  throw new Error(`${url} not ready after ${maxSecs} s`)
}

/** One request after another: the median time for the whole answer, and its size. */
async function latency(url, n = 10) {
  const times = []
  let bytes = 0
  for (let i = 0; i <= n; i++) {
    const t = performance.now()
    const r = await fetch(url)
    bytes = (await r.arrayBuffer()).byteLength
    if (!r.ok)
      throw new Error(`${url}: ${r.status}`)
    if (i)
      times.push(performance.now() - t)
  }
  return { ms: round(median(times), 1), kb: round(bytes / 1024, 1) }
}

/** `once` from `concurrency` clients at once for `secs`: how many a second went through, and how long they took. */
async function loadEach(once, secs = 15, concurrency = 16) {
  const times = []
  let errors = 0
  let last
  const end = performance.now() + secs * 1000
  await Promise.all(Array.from({ length: concurrency }, async () => {
    while (performance.now() < end) {
      const t = performance.now()
      try {
        await once()
        times.push(performance.now() - t)
      }
      catch (error) {
        errors++
        last = error
      }
    }
  }))
  // Not one worked: that's the measurement that failed, not a speed.
  if (!times.length)
    throw last
  return { rps: round(times.length / secs, 1), p50: round(median(times), 1), p99: round(pct(times, 0.99), 1), errors }
}

/** Requests from `concurrency` clients at once for `secs`. */
function load(url, secs, concurrency) {
  return loadEach(async () => {
    const r = await fetch(url)
    await r.arrayBuffer()
    if (!r.ok)
      throw new Error(String(r.status))
  }, secs, concurrency)
}

// GitLab sizes its installs by peak requests a second per 1,000 users, from its customers' traffic, CI included
// (docs.gitlab.com/administration/reference_architectures).
const PER_1000_USERS = { api: 20, web: 2, pull: 2, push: 1 }

/**
 * How many people, by that yardstick: each kind of request alone, as many at once as it takes, gives what one costs
 * (1 / its requests a second, at 16 clients; pushes at 4); people = 1,000 / what 1,000 people's mix costs a second.
 * API: Kova's JSON (`f.api`, each as often); web: the home and file pages from the load step; pull: `git ls-remote`, what a fetch with
 * nothing new asks of the server; push: a commit to a new branch, hooks and events included. On the low side: the
 * kinds are added up, though pages (Node) and git (its own processes) would share the cores.
 */
async function capacity(f, r, repoUrl, repo) {
  const api = []
  for (const path of f.api)
    api.push(await load(f.base + path))
  const pull = await loadEach(() => run('git', ['ls-remote', `${repoUrl}.git`]))
  // Pushes from a repo that borrows REPO's objects: one new commit on master each, to a branch of its own.
  const from = mkdtempSync(join(process.env.CLONE_TMP ?? tmpdir(), 'kova-push-'))
  sh('git', ['init', '-q', '--bare', from])
  writeFileSync(join(from, 'objects/info/alternates'), `${join(REPO, 'objects')}\n`)
  const tree = sh('git', ['-C', REPO, 'rev-parse', 'master^{tree}'])
  const parent = sh('git', ['-C', REPO, 'rev-parse', 'master'])
  let n = 0
  const push = await loadEach(async () => {
    const i = n++
    const sha = sh('git', ['-C', from, '-c', 'user.name=bench', '-c', 'user.email=bench@example.com', 'commit-tree', tree, '-p', parent, '-m', `load ${i}`])
    await run('git', ['-C', from, 'push', '-q', repo.push, `${sha}:refs/heads/load-${i}`])
  }, 15, 4)
  rmSync(from, { recursive: true, force: true })
  const cost = { api: api.reduce((sum, a) => sum + 1 / a.rps, 0) / api.length, web: (1 / r.load.home.rps + 1 / r.load.file.rps) / 2, pull: 1 / pull.rps, push: 1 / push.rps }
  const busy = Object.entries(PER_1000_USERS).reduce((sum, [kind, rps]) => sum + rps * cost[kind], 0)
  return { api: Object.fromEntries(f.api.map((path, i) => [path, api[i]])), pull, push, users: Math.floor(1000 / busy / 50) * 50 }
}

/**
 * A page as someone sees it: from navigating until the marker's text is visible, with an empty cache (a first visit)
 * and then with a warm one (coming back). Bytes and requests are the empty-cache visit's, counted until the network
 * is quiet; a first visit warms the server and is left out.
 */
async function browse(browser, url, marker, shot) {
  const cold = []
  const warm = []
  let traffic
  for (let i = 0; i < 6; i++) {
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 } })
    const page = await context.newPage()
    const t = { kb: 0, jsKb: 0, requests: 0 }
    const pending = []
    page.on('requestfinished', req => pending.push(req.sizes().then(s => {
      const kb = (s.responseBodySize + s.responseHeadersSize) / 1024
      t.kb += kb
      t.requests++
      if (req.resourceType() === 'script')
        t.jsKb += kb
    }, () => {})))
    const visit = async () => {
      const start = performance.now()
      await page.goto(url, { waitUntil: 'commit' })
      // Not waitFor: it looks again after 20, 50, 100, 100 and then every 500 ms, so pages of 600 and 1000 ms are alike.
      const shown = page.getByText(marker).filter({ visible: true }).first()
      while (!await shown.isVisible().catch(() => false)) {
        if (performance.now() - start > 60_000)
          throw new Error(`${url} never showed “${marker}”`)
        await sleep(10)
      }
      return performance.now() - start
    }
    const first = await visit()
    await page.waitForLoadState('networkidle').catch(() => {})
    await Promise.all(pending)
    // The first visit's traffic only: the second one (from the cache) would add its requests and its page again.
    page.removeAllListeners('requestfinished')
    if (i) {
      cold.push(first)
      traffic = { ...t }
    }
    else if (shot) {
      await page.screenshot({ path: shot })
    }
    const again = await visit()
    if (i)
      warm.push(again)
    await context.close()
  }
  return { coldMs: round(median(cold)), warmMs: round(median(warm)), kb: round(traffic.kb), jsKb: round(traffic.jsKb), requests: traffic.requests }
}

async function clone(url, depth) {
  const dir = mkdtempSync(join(process.env.CLONE_TMP ?? tmpdir(), 'kova-bench-'))
  try {
    return await seconds(() => run('git', ['clone', '--bare', '--quiet', ...depth ? ['--depth', '1'] : [], url, join(dir, 'r.git')]))
  }
  finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

async function measure(key, browser) {
  const f = { ...FORGES[key], container: `bench-${key}`, base: `http://localhost:${FORGES[key].port}` }
  const repoUrl = `${f.base}/${f.owner}/git`
  const r = { name: f.name, image: compose('config', '--images', key), imageMB: 0 }
  // Its layers unpacked. Not `image inspect`: with containerd's store its size counts the compressed layers as well.
  r.imageMB = mb(sh('docker', ['history', '--human=false', '--format', '{{.Size}}', r.image]).split('\n').reduce((sum, bytes) => sum + Number(bytes), 0))

  log(key, 'starting from an empty volume')
  compose('rm', '-fsv', key)
  sh('docker', ['volume', 'rm', '-f', ...JSON.parse(compose('config', '--format', 'json')).services[key].volumes.map(v => `kova-bench_${v.source}`)])
  r.firstStartS = await seconds(async () => {
    compose('up', '-d', key)
    await waitReady(f.base + f.ready, f.slow ? 1200 : 120)
  })
  let cg = cgroup(f.container)
  const repo = await f.setup(f)
  r.version = repo.version ? await repo.version() : (await api(`${f.base}/api/v1/version`)).version

  if (!ONLY_PAGES) {
    log(key, 'idle, no repositories')
    await settle(cg, f.slow ? 600 : 60)
    r.idleEmpty = await idle(cg)
  }
  // GitLab restarts its parts for a while after it first answers, a push in the middle of it included.
  else if (f.slow) {
    await settle(cg, 600)
  }

  log(key, 'push')
  let stop = peak(cg)
  r.pushS = await seconds(() => run('git', ['-C', REPO, 'push', '--mirror', '--quiet', repo.push]))
  await repo.afterPush?.()
  r.pushPeakMB = stop()
  // What each one does after a push (GitLab's housekeeping, Gitea's actions, Kova's gc a minute on) done first.
  r.afterPushS = await seconds(async () => {
    await sleep(70_000)
    await settle(cg, 600)
  })

  log(key, 'pages')
  mkdirSync(SHOTS, { recursive: true })
  const subject = sh('git', ['-C', REPO, 'log', '-1', '--format=%s', 'master'])
  const markers = { home: 'Git - fast, scalable, distributed revision control system', tree: 'BreakingChanges.adoc', file: 'USE_THE_REPOSITORY_VARIABLE', commits: subject, commit: 'follows the path separately', blame: 'memory_limit_check' }
  stop = peak(cg)
  r.pages = {}
  for (const [page, marker] of Object.entries(markers)) {
    const url = repoUrl + f.urls[page]
    r.pages[page] = { html: await latency(url), browser: await browse(browser, url, marker, join(SHOTS, `${key}-${page}.png`)) }
    log(key, page, JSON.stringify(r.pages[page]))
  }
  if (ONLY_PAGES) {
    stop()
    compose('rm', '-fsv', key)
    const had = results.forges[key]
    return { ...had, pages: { ...had.pages, ...r.pages } }
  }
  r.pages.raw = { html: await latency(repoUrl + f.urls.raw) }
  r.browsePeakMB = stop()

  log(key, 'load')
  stop = peak(cg)
  r.load = {}
  for (const page of ['home', 'raw', 'file']) {
    r.load[page] = await load(repoUrl + f.urls[page])
    if (cg.running())
      continue
    // Died (out of memory): noted, started again for the rest.
    const logs = sh('sh', ['-c', `docker logs --tail 40 ${f.container} 2>&1`])
    r.load[page].crashed = logs.split('\n').find(l => /FATAL|panic|Killed|out of memory/i.test(l)) ?? 'exited'
    log(key, 'crashed under load:', r.load[page].crashed)
    compose('start', key)
    await waitReady(f.base + f.ready, f.slow ? 1200 : 120)
    cg = cgroup(f.container)
  }
  r.loadPeakMB = stop()
  log(key, JSON.stringify(r.load))

  log(key, 'clones')
  stop = peak(cg)
  const full = []
  const shallow = []
  for (let i = 0; i < 3; i++) {
    full.push(await clone(`${repoUrl}.git`))
    shallow.push(await clone(`${repoUrl}.git`, 1))
  }
  r.clone = { fullS: median(full), shallowS: median(shallow) }
  r.clonePeakMB = stop()

  log(key, 'idle after use')
  await sleep(60_000)
  r.idleAfter = await idle(cg)
  r.diskMB = mb(Number(sh('docker', ['exec', f.container, 'du', '-sk', f.data]).split(/\s/)[0]) * 1024)
  r.processes = sh('docker', ['top', f.container]).split('\n').length - 1

  if (f.api) {
    log(key, 'capacity')
    stop = peak(cg)
    r.capacity = await capacity(f, r, repoUrl, repo)
    r.capacityPeakMB = stop()
    log(key, JSON.stringify(r.capacity))
  }

  log(key, 'restart')
  r.restartS = await seconds(async () => {
    sh('docker', ['restart', f.container])
    await waitReady(f.base + f.ready, f.slow ? 1200 : 120)
  })
  compose('rm', '-fsv', key)
  log(key, 'done', JSON.stringify(r))
  return r
}

if (!REPO || !existsSync(join(REPO, 'HEAD')))
  throw new Error('REPO=<a bare clone of https://github.com/git/git>')
const keys = process.argv.slice(2).length ? process.argv.slice(2) : Object.keys(FORGES)
const own = chromium.executablePath()
const browser = await chromium.launch({ executablePath: existsSync(own) ? undefined : '/usr/bin/chromium' })
results.machine = {
  cpu: cpus()[0].model.trim(),
  cores: cpus().length,
  ramGB: Math.round(totalmem() / 2 ** 30),
  docker: sh('docker', ['version', '-f', '{{.Server.Version}}']),
  browser: `Chromium ${browser.version()}`,
  cpuset: JSON.parse(compose('config', '--format', 'json')).services.kova.cpuset,
}
results.repo = {
  name: 'git/git',
  commit: sh('git', ['-C', REPO, 'rev-parse', 'master']),
  commits: Number(sh('git', ['-C', REPO, 'rev-list', '--count', 'master'])),
  files: sh('git', ['-C', REPO, 'ls-tree', '-r', '--name-only', 'master']).split('\n').length,
  refs: sh('git', ['-C', REPO, 'for-each-ref']).split('\n').length,
}
for (const key of keys) {
  results.forges[key] = { ...await measure(key, browser), date: new Date().toISOString().slice(0, 10) }
  writeFileSync(OUT, `${JSON.stringify(results, null, 2)}\n`)
}
await browser.close()
