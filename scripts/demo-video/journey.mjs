// What the trailer "journey" is cut from (cuts/journey.mjs): one bug, from its issue to the release that has the fix,
// on acme/mobile-app with real CI, then a feature at a time. Dark, and closer than the tour (a 1200 px page at the same
// 2880 px), so its text stays readable in a trailer's window. Each step starts from the checkpoint of the one before
// and leaves its own, so any of them can be recorded again alone. Into .work/out/journey/ with takes.json.
//   scripts/demo-video/env.sh build && node scripts/demo-video/journey.mjs world   → a fresh seed, CI, faces
//   node scripts/demo-video/journey.mjs [step…]                                    → every step, or those named
import { execFileSync, spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import process from 'node:process'
import { DatabaseSync } from 'node:sqlite'

const DIR = new URL('.', import.meta.url).pathname
process.env.DEMO_OUT ??= `${DIR}.work/out/journey/`
process.env.DEMO_WIDTH ??= '1200'
process.env.NARRATE ??= '0'
const { BASE, launch, OUT, scene, setScene, sleep } = await import('./lib.mjs')
const { as, CI_FILES, ciDone, commitInto, drawFaces, drawScreen, facts, KEY, keygen, kovaOnMain, saveFacts, startRunner, STATE } = await import('./world.mjs')

const APP = 'acme/mobile-app'
const SITE = 'acme/website'
const THEMES = ['kova', 'catppuccin', 'nord', 'tokyo', 'rosepine', 'dracula', 'gruvbox', 'solarized', 'forest', 'midnight', 'graphite']
function env(...args) {
  const { status } = spawnSync('bash', [`${DIR}env.sh`, ...args], { stdio: 'inherit' })
  if (status)
    process.exit(status)
}

const page = user => ({ role: user.toUpperCase(), context: { storageState: `${STATE}${user}.json`, colorScheme: 'dark' } })
/** The camera looks here from now on (it follows the cursor otherwise). */
async function look(h, locator, dy = 0, dx = 0) {
  const b = await locator.boundingBox()
  h.cursor.push([+h.rec.now().toFixed(3), Math.round(b.x + b.width / 2 + dx), Math.round(b.y + b.height / 2 + dy)])
}

/** Scrolls the page by dy px: a function of its body, which finds the part of it that scrolls. */
function scrollDown(body, dy) {
  const box = [...body.querySelectorAll('main, main *')].find(e => e.scrollHeight > e.clientHeight + 40 && /auto|scroll/.test(getComputedStyle(e).overflowY))
  ;(box ?? document.scrollingElement).scrollBy({ top: dy, behavior: 'smooth' })
}

// ─── the world ───

// The bug: a slot that ends exactly at closing time is left out.
const BUG = { '.github/workflows/ci.yml': CI_FILES['.github/workflows/ci.yml'], ...CI_FILES, 'src/slots.ts': CI_FILES['src/slots.ts'].replace('t + length <= close', 't + length < close') }
BUG['test/slots.test.ts'] = `import assert from 'node:assert/strict'
import { test } from 'node:test'
import { freeSlots } from '../src/slots.ts'

test('booked slots are left out', () => assert.deepEqual(freeSlots(540, 645, [570, 600]), [540]))
`

async function world(browser) {
  env('reset')
  for (const key of Object.keys(facts))
    delete facts[key]
  mkdirSync(STATE, { recursive: true })
  await drawFaces(browser)
  kovaOnMain()
  const alice = await as('alice')
  const mira = await as('mira')
  // The seed leaves Bob's timer running; here it would only draw the eye.
  await (await as('bob')).call('DELETE', '/me/timer')
  commitInto(APP, { files: BUG, message: 'CI: tests in two shards, then the bundle', who: 'bob' })
  for (const [name, value, secret] of [['STORE_TOKEN', 'st_8f3a61c0d29b4e77', true], ['API_URL', 'https://store.acme.test', false]])
    await alice.call('POST', `/repos/${APP}/actions/secrets`, { name, value, secret })
  await startRunner(mira.api)
  await keygen()
  await alice.call('POST', '/me/keys', { title: 'laptop', key: readFileSync(`${KEY}.pub`, 'utf8') })
  saveFacts()
}

/** A page as a picture, as wide as the takes are. */
async function still(browser, api, { path, file, scheme }) {
  const ctx = await browser.newContext({ viewport: { width: 1200, height: 625 }, deviceScaleFactor: 1.6, colorScheme: scheme, locale: 'en-GB', timezoneId: 'Europe/Ljubljana', storageState: await api.storageState() })
  const p = await ctx.newPage()
  await p.goto(BASE + path, { waitUntil: 'networkidle' })
  await p.waitForFunction(() => document.getElementById('__nuxt')?.__vue_app__?.$nuxt?.isHydrating === false)
  await sleep(400)
  await p.screenshot({ path: file, type: 'jpeg', quality: 92 })
  await ctx.close()
}

// Where each device's picture is in the recording (2880 × 1500 px): [left, top, width, height in CSS px, scale].
const DEVICES = { desk: [0, 0, 1440, 750, 1], tab: [1450, 0, 820, 1180, 1], phone: [2280, 0, 390, 844, 1.52] }
/** One recording of several iframes on the site's origin (its cookies), each at a device's size on a path of its own. */
async function framed(browser, name, frames, paths, run) {
  const px = v => `${v / (2880 / 1200)}px`
  const stage = async p => {
    await p.goto(`${BASE}/api/health`)
    await p.setContent(`<!doctype html><style>html, body { margin: 0; height: 100%; background: #000; overflow: hidden } iframe { position: absolute; border: 0; transform-origin: 0 0 }</style>
      ${Object.entries(frames).map(([id, [x, y, w, h, s]]) => `<iframe id="${id}" src="${BASE}${paths[id]}" style="left:${px(x)};top:${px(y)};width:${w}px;height:${h}px;transform:scale(${s / (2880 / 1200)})"></iframe>`).join('')}`)
    for (const f of p.mainFrame().childFrames()) {
      await f.waitForLoadState('load')
      await f.waitForFunction(() => document.getElementById('__nuxt')?.__vue_app__?.$nuxt?.isHydrating === false, null, { timeout: 30_000 })
    }
    await sleep(1500)
  }
  await scene(browser, { name, ...page('alice'), setup: stage }, (p, h) => run(h, (fn, arg) => Promise.all(Object.keys(frames).map(id => p.frameLocator(`#${id}`).locator('body').evaluate(fn, arg)))))
  const file = `${OUT}crops.json`
  const crops = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : {}
  // In px of the recording.
  crops[name] = Object.fromEntries(Object.entries(frames).map(([id, [x, y, w, h, s]]) => [id, { x, y, w: Math.round(w * s), h: Math.round(h * s) }]))
  writeFileSync(file, JSON.stringify(crops, null, 1))
}

// ─── one bug, from its issue to its release ───

const TITLE = 'The last slot of the day never shows'
const BRANCH = 'fix/last-slot'

const STEPS = {
  world,

  // Bob writes it down.
  issue: b => scene(b, { name: 'issue', ...page('bob'), start: `/${APP}/issues/new` }, async (page, h) => {
    await h.pause(300)
    await h.type(h.field('Title'), TITLE, { delay: 26 })
    await h.click(page.getByRole('textbox', { name: /^Markdown/ }).or(page.locator('textarea')).first(), { pause: 50 })
    h.keys.push({ t: h.rec.now(), d: 1.4 })
    await page.keyboard.type('Bistro Lipa closes at 21:00, but 20:30 can\'t be booked.', { delay: 22 })
    await h.click(page.getByRole('button', { name: 'Open issue' }))
    await page.waitForURL(/\/issues\/\d+$/)
    await h.hydrated()
    facts.issue = Number(page.url().match(/\d+$/)[0])
    saveFacts()
    await look(h, page.getByRole('heading', { name: TITLE }).first(), 60)
    await h.pause(1600)
  }),

  // Alice makes its branch from its menu.
  branch: b => scene(b, { name: 'branch', ...page('alice'), start: `/${APP}/issues/${facts.issue}` }, async (page, h) => {
    await h.pause(300)
    await h.click(page.getByRole('button', { name: 'More', exact: true }).first())
    await h.click(h.option('Create a branch'))
    const name = h.field('Name', h.dialog())
    await name.waitFor()
    await h.pause(250)
    await h.click(name, { pause: 60 })
    await page.keyboard.press('Control+A')
    h.keys.push({ t: h.rec.now(), d: 0.7 })
    await page.keyboard.type(BRANCH, { delay: 45 })
    await h.pause(200)
    await h.click(page.getByRole('button', { name: 'Create branch' }))
    await h.pause(1600)
  }),

  // The fix, committed and pushed from her laptop, for real; the cut draws the terminal itself from what git said.
  push: async () => {
    const dir = `${STATE}laptop/`
    rmSync(dir, { recursive: true, force: true })
    const git = (...args) => {
      const r = spawnSync('git', ['-c', 'color.ui=always', ...args], { cwd: existsSync(dir) ? dir : undefined, encoding: 'utf8', env: { ...process.env, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1', GIT_AUTHOR_NAME: 'Alice Kranjc', GIT_AUTHOR_EMAIL: 'alice@demo.test', GIT_COMMITTER_NAME: 'Alice Kranjc', GIT_COMMITTER_EMAIL: 'alice@demo.test', GIT_SSH_COMMAND: `ssh -i ${KEY} -o IdentitiesOnly=yes -o StrictHostKeyChecking=no -o UserKnownHostsFile=/dev/null -o LogLevel=ERROR` } })
      if (r.status)
        throw new Error(`git ${args.join(' ')}: ${r.stderr}`)
      return (r.stdout + r.stderr).split('\n').filter(l => !l.startsWith('**')).join('\n').trimEnd()
    }
    git('clone', '-q', '-b', BRANCH, `ssh://git@localhost:2225/${APP}.git`, dir)
    writeFileSync(`${dir}src/slots.ts`, CI_FILES['src/slots.ts'])
    writeFileSync(`${dir}test/slots.test.ts`, CI_FILES['test/slots.test.ts'])
    const diff = git('diff', '-U1', 'src/slots.ts')
    const commit = git('commit', '-am', 'Show the last slot of the day')
    const push = git('push')
    writeFileSync(`${OUT}terminal.json`, JSON.stringify({ diff, commit, push }, null, 1))
  },

  // Its pull request starts the workflow: two test jobs at once, then the bundle, their logs as they're written.
  checks: async b => {
    const alice = await as('alice')
    facts.pull = (await alice.call('POST', `/repos/${APP}/pulls`, { title: 'Show the last slot of the day', body: `A slot that ends right at closing time counts too. With a test for it.\n\nFixes #${facts.issue}`, head: BRANCH, base: 'main' })).number
    // The run is planned right after the answer.
    for (facts.run = 0; !facts.run; await sleep(100))
      facts.run = (await alice.call('GET', `/repos/${APP}/actions/runs`)).runs[0]?.number ?? 0
    saveFacts()
    // Each state for a moment, the seconds between them left out.
    const run = page => page.request.get(`${BASE}/api/repos/${APP}/actions/runs/${facts.run}`).then(r => r.json())
    await scene(b, { name: 'checks', ...page('alice'), start: `/${APP}/actions/runs/${facts.run}` }, async (page, h) => {
      const row = name => page.locator('main .v-list-item').filter({ hasText: new RegExp(`^\\s*${name}`) }).first()
      const until = test => h.skip(async () => {
        for (let i = 0; i < 400 && !test(await run(page)); i++)
          await sleep(150)
        // The page asks every two seconds.
        await sleep(2300)
      })
      await until(r => r.jobs[0].logLines > 5)
      await h.pause(700)
      await until(r => r.jobs[0].steps.some(s => s.startedAt && s.logIndex))
      await h.pause(700)
      await until(r => r.jobs[0].status === 'success')
      await h.pause(300)
      await h.click(row('Unit tests'))
      await h.pause(1100)
      await h.skip(() => ciDone(page, APP))
      await h.skip(() => sleep(2300))
      await look(h, page.getByRole('heading', { name: /Show the last slot/ }).first(), 90, 60)
      await h.pause(1600)
    })
  },

  // Bob reads the change: a comment on the line that fixes it, and his approval.
  review: b => scene(b, { name: 'review', ...page('bob'), start: `/${APP}/pull/${facts.pull}?tab=files` }, async (page, h) => {
    await h.pause(400)
    const line = page.locator('[data-line-index]').filter({ hasText: 't + length <= close' }).first()
    await h.hover(line)
    await h.pause(200)
    await h.click(page.locator('[data-utility-button]').first())
    await h.type(page.getByRole('textbox', { name: 'Comment on this line (markdown)' }), 'One character. Nice catch!', { delay: 38 })
    await h.click(page.getByRole('button', { name: 'Add single comment' }))
    await h.pause(1100)
    await h.click(page.getByRole('button', { name: 'Review', exact: true }))
    await h.click(page.getByRole('radio', { name: 'Approve' }))
    await h.click(page.locator('.v-overlay--active').getByRole('button', { name: /review/i }).last())
    await h.toast('Review sent').waitFor()
    await h.pause(1200)
  }),

  // Checks green, approved: squashed into main, and the issue closes with it.
  merge: b => scene(b, { name: 'merge', ...page('alice'), start: `/${APP}/pull/${facts.pull}`, setup: async (page, h) => {
    await page.getByRole('button', { name: 'How to merge' }).click()
    await h.option('Squash and merge', false).click()
    await page.getByText('Successful in').nth(1).evaluate(e => e.scrollIntoView({ block: 'center' }))
    await sleep(600)
  } }, async (page, h) => {
    await h.pause(700)
    await h.click(page.getByRole('button', { name: 'Squash and merge', exact: true }))
    await page.getByText(/merged it into/).waitFor()
    await h.pause(1000)
    const title = page.getByRole('heading', { name: /Show the last slot/ }).first()
    await title.evaluate(e => e.scrollIntoView({ block: 'center', behavior: 'smooth' }))
    await h.pause(800)
    await look(h, title, 30)
    await h.pause(1400)
  }),

  // A release: its tag, its notes written from what was merged, out.
  release: b => scene(b, { name: 'release', ...page('alice'), start: `/${APP}/releases` }, async (page, h) => {
    await h.pause(300)
    await h.click(page.getByRole('button', { name: 'New release' }))
    await h.click(h.field('Tag', h.dialog()), { pause: 100 })
    h.keys.push({ t: h.rec.now(), d: 0.5 })
    await page.keyboard.type('v1.3.0', { delay: 60 })
    await page.keyboard.press('Tab')
    await h.pause(200)
    await h.click(page.getByRole('button', { name: 'Write them from what was merged' }))
    await h.pause(900)
    await h.click(page.getByRole('button', { name: 'Save', exact: true }))
    await page.getByText('Latest', { exact: true }).waitFor()
    await h.pause(2000)
  }),

  // ─── a feature each, on what the story left ───

  // Two pull requests on the website: one that changes a picture, one that conflicts with main.
  stage: async b => {
    const before = await drawScreen(b, false)
    const after = await drawScreen(b, true)
    commitInto(SITE, { files: { 'design/booking.png': before }, message: 'The booking screen, as it is', who: 'carol' })
    commitInto(SITE, { branch: 'design/booking', files: { 'design/booking.png': after }, message: 'The booking screen in the new colours', who: 'carol' })
    const footer = line => `<template>\n  <footer>\n    <p>Acme Studio · Trubarjeva 10, Ljubljana</p>\n    <p>${line}</p>\n  </footer>\n</template>\n`
    commitInto(SITE, { files: { 'components/SiteFooter.vue': footer('+386 1 234 56 78') }, message: 'Phone number in the footer', who: 'carol' })
    commitInto(SITE, { branch: 'footer-hours', from: 'origin/main~1', files: { 'components/SiteFooter.vue': footer('Mon–Fri 9:00–17:00') }, message: 'Opening hours in the footer', who: 'bob' })
    const [bob, carol] = [await as('bob'), await as('carol')]
    facts.picture = (await carol.call('POST', `/repos/${SITE}/pulls`, { title: 'The booking screen in the new colours', body: '', head: 'design/booking', base: 'main' })).number
    facts.conflict = (await bob.call('POST', `/repos/${SITE}/pulls`, { title: 'Opening hours in the footer', body: '', head: 'footer-hours', base: 'main' })).number
    saveFacts()
  },

  // A changed picture, before and after under one line to drag.
  picture: b => scene(b, { name: 'picture', ...page('alice'), start: `/${SITE}/pull/${facts.picture}?tab=files` }, async (page, h) => {
    await h.pause(300)
    await h.click(page.getByRole('button', { name: 'Compare the pictures' }))
    await h.pause(500)
    await h.click(page.getByRole('button', { name: 'Swipe', exact: true }))
    await h.pause(300)
    const picture = await page.locator('.v-overlay--active .picture').boundingBox()
    const y = picture.y + picture.height * 0.62
    await h.glide(picture.x + picture.width / 2, y)
    await page.mouse.down()
    const t = h.rec.now()
    await h.glide(picture.x + picture.width * 0.97, y, { slow: 3 })
    await h.glide(picture.x + picture.width * 0.03, y, { slow: 4.5 })
    await h.glide(picture.x + picture.width * 0.5, y, { slow: 2.6 })
    h.keys.push({ t, d: h.rec.now() - t })
    await page.mouse.up()
    await h.pause(700)
  }),

  // A conflict settled in the browser: both lines, one commit.
  conflict: b => scene(b, { name: 'conflict', ...page('alice'), start: `/${SITE}/pull/${facts.conflict}`, setup: async page => {
    await page.locator('main a, main button').filter({ hasText: 'Resolve conflicts' }).evaluate(e => e.scrollIntoView({ block: 'center' }))
    await sleep(500)
  } }, async (page, h) => {
    await h.pause(400)
    await h.click(page.locator('main a, main button').filter({ hasText: 'Resolve conflicts' }))
    const both = page.getByRole('button', { name: 'Accept both' }).first()
    await both.waitFor()
    await h.pause(700)
    await h.click(both)
    await h.pause(700)
    await h.click(page.getByRole('button', { name: 'Commit the merge' }))
    await page.locator('.v-snackbar').filter({ hasText: 'Merged main into' }).first().waitFor()
    await h.pause(1400)
  }),

  // Ctrl+K, a few letters, the file.
  palette: b => scene(b, { name: 'palette', ...page('alice'), start: '/acme/kova' }, async (page, h) => {
    await h.pause(500)
    await h.key('Control+k', { show: false })
    await look(h, page.locator('.v-overlay--active input').first(), 110)
    h.keys.push({ t: h.rec.now(), d: 0.8 })
    await page.keyboard.type('pulls.ts', { delay: 90 })
    await h.pause(500)
    await h.click(page.locator('.v-overlay--active .v-list-item').filter({ hasText: 'server/utils/pulls.ts' }).first())
    await page.waitForURL(/blob\/.*pulls\.ts/)
    await page.locator('[data-column-number="1"]').first().waitFor()
    await h.pause(1600)
  }),

  // A card from In progress to Done.
  board: b => scene(b, { name: 'board', ...page('alice'), start: `/${SITE}/board`, setup: async page => {
    await page.locator('main .overflow-x-auto:has(section)').evaluate(e => e.scrollTo({ left: e.scrollWidth }))
    await sleep(500)
  } }, async (page, h) => {
    const column = name => page.locator('main section').filter({ has: page.locator('header span', { hasText: new RegExp(`^${name}$`) }) }).first()
    await h.pause(400)
    const t = h.rec.now()
    await h.drag(column('Review').locator('[data-drag="card"]').first(), column('Done').locator('[data-drag="card"]').first(), { at: { x: 0.5, y: 0.2 }, slow: 2 })
    h.keys.push({ t, d: h.rec.now() - t - 0.6 })
    await h.pause(1400)
  }),

  // An hourly rate, and the month has a price.
  hours: b => scene(b, { name: 'hours', ...page('alice'), start: '/time' }, async (page, h) => {
    await h.pause(400)
    await h.type(page.getByLabel('Hourly rate', { exact: true }), '65', { delay: 160 })
    await h.pause(900)
    await page.locator('body').evaluate(scrollDown, 260)
    await h.pause(900)
    await h.pause(900)
  }),

  // ─── stills and devices ───

  // One page in every theme, light and dark: stills for a wall of them.
  themes: async b => {
    const dir = `${OUT}themes/`
    mkdirSync(dir, { recursive: true })
    const { api, call } = await as('alice')
    for (const theme of THEMES) {
      await call('PATCH', '/me', { theme })
      for (const scheme of ['light', 'dark'])
        await still(b, api, { path: `/${SITE}/board`, file: `${dir}${theme}-${scheme}.jpg`, scheme })
    }
  },

  // The rest of Kova, a page each.
  pages: async b => {
    const dir = `${OUT}pages/`
    mkdirSync(dir, { recursive: true })
    const { api } = await as('alice')
    const mira = (await as('mira')).api
    const { sha } = await (await api.get('/api/repos/acme/kova/commits?ref=main&limit=1')).json().then(r => (r.commits ?? r)[0])
    for (const [name, path, user = api] of [
      ['home', '/'],
      ['code', '/acme/kova'],
      ['file', '/acme/kova/blob/main/server/utils/git.ts'],
      ['blame', '/acme/kova/blame/main/server/utils/pulls.ts'],
      ['commits', '/acme/kova/commits/main'],
      ['commit', `/acme/kova/commit/${sha}`],
      ['search', '/acme/kova/search?q=mergePull'],
      ['issues', `/${SITE}/issues`],
      ['issue', `/${SITE}/issues/2`],
      ['pull', `/${SITE}/pull/23`],
      ['diff', `/${SITE}/pull/23?tab=files`],
      ['board', `/${SITE}/board`],
      ['run', `/${APP}/actions/runs/${facts.run}`],
      ['wiki', `/${SITE}/wiki`],
      ['releases', `/${SITE}/releases`],
      ['time', '/time'],
      ['org', '/acme'],
      ['profile', '/alice'],
      ['settings', '/settings'],
      ['admin', '/admin', mira],
      ['insights', '/acme/kova/insights'],
      ['notifications', '/notifications'],
      ['snippets', '/snippets'],
      ['migrate', '/new/migrate'],
    ])
      await still(b, user, { path, file: `${dir}${name}.jpg`, scheme: 'dark' })
  },

  // The README's and the website's screenshots: docs/media, WebP, 1920 × 1080 and phones at 540 × 960.
  shots: async b => {
    const media = `${DIR}../../docs/media/`
    const [alice, bob] = [await as('alice'), await as('bob')]
    // Bob's stopwatch has been running for a while.
    const db = new DatabaseSync(`${DIR}.work/data/app.db`)
    db.prepare(`INSERT INTO time_entries (issue_id, user_id, started_at)
      SELECT i.id, u.id, ? FROM issues i JOIN repos r ON r.id = i.repo_id JOIN users o ON o.id = r.owner_id JOIN users u ON u.name = 'bob'
      WHERE o.name = 'acme' AND r.name = 'website' AND i.number = 4`).run(new Date(Date.now() - 41 * 60_000 - 16_000).toISOString())
    db.close()
    const wide = { viewport: { width: 1440, height: 810 }, deviceScaleFactor: 4 / 3 }
    const phone = { viewport: { width: 360, height: 640 }, deviceScaleFactor: 1.5, isMobile: true, hasTouch: true }
    async function shoot(name, path, { who = alice, scheme = 'dark', size = wide, run } = {}) {
      const ctx = await b.newContext({ ...size, colorScheme: scheme, locale: 'en-GB', timezoneId: 'Europe/Ljubljana', storageState: await who.api.storageState() })
      const p = await ctx.newPage()
      await p.goto(BASE + path, { waitUntil: 'networkidle' })
      await p.waitForFunction(() => document.getElementById('__nuxt')?.__vue_app__?.$nuxt?.isHydrating === false)
      await run?.(p)
      await sleep(600)
      const png = await p.screenshot({ type: 'png' })
      await ctx.close()
      execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'png_pipe', '-i', '-', '-c:v', 'libwebp', '-quality', '86', `${media}${name}.webp`], { input: png })
    }
    const file = '/acme/kova/blob/main/server/utils/git.ts'
    const { sha } = (await alice.call('GET', '/repos/acme/kova/commits?ref=main&q=pings&limit=1')).commits[0]
    await shoot('home', '/')
    await shoot('code', file)
    await shoot('code-light', file, { scheme: 'light' })
    await shoot('commit', `/acme/kova/commit/${sha}`)
    await shoot('pull', `/${SITE}/pull/23`)
    await shoot('review', `/${SITE}/pull/23?tab=files`)
    await shoot('board', `/${SITE}/board`)
    await shoot('issues', '/acme/kova/issues')
    await shoot('checks', `/${APP}/actions/runs/${facts.run}`, { run: p => p.getByText('Unit tests', { exact: true }).click() })
    await shoot('picture', `/${SITE}/pull/${facts.picture}?tab=files`, { run: async p => {
      await p.getByRole('button', { name: 'Compare the pictures' }).click()
      await p.getByRole('button', { name: 'Swipe', exact: true }).click()
    } })
    await shoot('time', '/time', { who: bob, run: p => p.getByLabel('Hourly rate', { exact: true }).fill('65') })
    await shoot('palette', '/acme/kova', { run: async p => {
      await p.keyboard.press('Control+k')
      await p.keyboard.type('pull')
      await sleep(900)
    } })
    await shoot('themes', '/settings', { scheme: 'light', run: p => p.getByText('Dracula', { exact: true }).first().evaluate(e => e.scrollIntoView({ block: 'center' })) })
    await shoot('phone-repo', `/${SITE}`, { size: phone })
    await shoot('phone-code', file, { size: phone })
    await shoot('phone-board', `/${SITE}/board`, { size: phone })
    await shoot('phone-issue', `/${SITE}/issues/2`, { size: phone })
    await shoot('phone-time', '/time', { size: phone, who: bob })
  },

  // The same Kova on a desktop, a tablet and a phone, in one recording (an iframe each), so the three play in step.
  devices: async b => {
    await framed(b, 'devices', DEVICES, Object.fromEntries(Object.keys(DEVICES).map(id => [id, `/${SITE}/board`])), async (h, all) => {
      await h.pause(1200)
      await all(body => {
        const row = body.querySelector('main .overflow-x-auto:has(section)')
        row.scrollBy({ left: row.querySelector('section').offsetWidth + 12, behavior: 'smooth' })
      })
      await h.pause(1900)
      await all(body => {
        const row = body.querySelector('main .overflow-x-auto:has(section)')
        row.scrollBy({ left: row.querySelector('section').offsetWidth + 12, behavior: 'smooth' })
      })
      await h.pause(2200)
    })
  },

  // Four phones, as large as the recording lets them be: a day's work on the way home.
  phones: async b => {
    const phone = i => [i * 700, 0, 390, 844, 693 / 390]
    await framed(b, 'phones', { p0: phone(0), p1: phone(1), p2: phone(2), p3: phone(3) }, { p0: '/', p1: `/${APP}/pull/${facts.pull}?tab=files`, p2: `/${APP}/actions/runs/${facts.run}`, p3: '/time' }, async (h, all) => {
      await h.pause(1100)
      await all(scrollDown, 360)
      await h.pause(3200)
    })
  },
}

// ─── running them ───

const names = Object.keys(STEPS)
const only = process.argv.slice(2)
const list = only.length ? names.filter(s => only.includes(s)) : names.filter(s => s !== 'world' || !existsSync(`${DIR}.work/ckpt/j-world.tar`))
const browser = await launch()
const made = []
try {
  for (const name of list) {
    console.log(name)
    // The features each start from the same stage, so none inherits what another did.
    const before = names.indexOf(name) > names.indexOf('stage') ? 'stage' : names[names.indexOf(name) - 1]
    if (before)
      env('load', `j-${before}`)
    // Read again: a checkpoint has its own facts.
    for (const key of Object.keys(facts))
      delete facts[key]
    Object.assign(facts, existsSync(`${STATE}facts.json`) ? JSON.parse(readFileSync(`${STATE}facts.json`, 'utf8')) : {})
    setScene(name)
    await STEPS[name](browser)
    made.push(name)
    if (names.indexOf(name) <= names.indexOf('stage'))
      env('save', `j-${name}`)
  }
}
finally {
  await browser.close()
  // Each clip under its own name, merged into takes.json.
  if (existsSync(`${OUT}progress.json`)) {
    const clips = JSON.parse(readFileSync(`${OUT}progress.json`, 'utf8')).clips
    const kept = existsSync(`${OUT}takes.json`) ? JSON.parse(readFileSync(`${OUT}takes.json`, 'utf8')).clips : []
    for (const c of clips) {
      renameSync(c.file, `${OUT}${c.name}.mp4`)
      c.file = `${OUT}${c.name}.mp4`
    }
    const all = [...kept.filter(k => !clips.some(c => c.name === k.name)), ...clips]
    writeFileSync(`${OUT}takes.json`, JSON.stringify({ clips: all }, null, 1))
    rmSync(`${OUT}progress.json`)
    console.log(clips.map(c => `${c.name} ${c.duration.toFixed(1)} s`).join(', '))
  }
}
