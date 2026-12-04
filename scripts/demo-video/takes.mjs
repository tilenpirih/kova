// The trailer's takes: short recordings made for it, each one thing done start to finish in a few seconds, so a shot
// shows what a click does: a card dragged to Done, Ctrl+K to a file, a line commented, a pull request merged, eight
// themes in a row, a timer started, where to migrate from, one command to run it. lib.mjs logs where the cursor went,
// for the trailer's camera to follow. Into .work/out/takes/ with takes.json. Each take starts from the same data: the
// tour's end, kept as the checkpoint "takes" the first time (env.sh save / load), loaded again before every take, so
// none inherits another's theme or running timer.
//   node scripts/demo-video/takes.mjs [name…]    → every take, or those named
import { spawnSync } from 'node:child_process'
import { existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { request } from 'playwright-core'

const DIR = new URL('.', import.meta.url).pathname
process.env.DEMO_OUT ??= `${DIR}.work/out/takes/`
process.env.NARRATE ??= '0'
const { BASE, launch, OUT, scene, setScene, sleep, terminalPage } = await import('./lib.mjs')

const STATE = `${DIR}.work/out/state/`
const alice = { storageState: `${STATE}alice.json` }
// env.sh's own output folder, where the sessions are, not ours.
const env = { ...process.env }
delete env.DEMO_OUT
if (!existsSync(`${DIR}.work/ckpt/takes.tar`))
  spawnSync('bash', [`${DIR}env.sh`, 'save', 'takes'], { stdio: 'inherit', env })
const load = () => spawnSync('bash', [`${DIR}env.sh`, 'load', 'takes'], { stdio: 'inherit', env })

const column = (page, name) => page.locator('section.board-column').filter({ has: page.locator('header span', { hasText: new RegExp(`^${name}$`) }) }).first()
/**
 * Where the trailer's camera should look from now (it follows the cursor otherwise): a point among the cursor's,
 * `dy` px under the element's middle (to take in what opens under a field).
 */
async function look(h, locator, dy = 0, dx = 0) {
  const b = await locator.boundingBox()
  h.cursor.push([+h.rec.now().toFixed(3), Math.round(b.x + b.width / 2 + dx), Math.round(b.y + b.height / 2 + dy)])
}
/** Ctrl+K and a few letters, as keycaps and typing, the camera on the palette. */
async function palette(page, h, text) {
  await h.key('Control+k')
  await look(h, page.locator('.v-overlay--active input').first(), 110)
  h.keys.push({ t: h.rec.now(), d: text.length * 0.09 })
  await page.keyboard.type(text, { delay: 90 })
}

const TAKES = {
  // A card from In progress to Done: dropped there, its issue closes.
  'board-done': b => scene(b, { name: 'board-done', role: 'ALICE', context: alice, start: '/acme/website/board', setup: async page => {
    await page.locator('.overflow-x-auto').filter({ has: page.locator('section.board-column') }).first().evaluate(e => e.scrollTo({ left: e.scrollWidth }))
    await sleep(500)
  } }, async (page, h) => {
    await h.pause(400)
    // The drag counts as busy for the camera: in close for it.
    const t = h.rec.now()
    await h.drag(column(page, 'In progress').locator('[data-drag="card"]').first(), column(page, 'Done').locator('[data-drag="card"]').first(), { at: { x: 0.5, y: 0.2 }, slow: 1.6 })
    h.keys.push({ t, d: h.rec.now() - t - 0.6 })
    await h.pause(1000)
  }),

  // Ctrl+K, a few letters, the file in the list: open.
  'palette': b => scene(b, { name: 'palette', role: 'ALICE', context: alice, start: '/acme/kova' }, async (page, h) => {
    await h.pause(400)
    await palette(page, h, 'pulls.ts')
    await h.pause(400)
    await h.click(page.locator('.v-overlay--active .v-list-item').filter({ hasText: 'server/utils/pulls.ts' }).first())
    await page.waitForURL(/blob\/.*pulls\.ts/)
    await page.locator('[data-column-number="1"]').first().waitFor()
    await h.pause(1400)
  }),

  // Ctrl+K, a name, Enter: its first line searches the code, every match highlighted.
  'search': b => scene(b, { name: 'search', role: 'ALICE', context: alice, start: '/acme/kova' }, async (page, h) => {
    await h.pause(400)
    await palette(page, h, 'mergePull')
    await h.pause(400)
    await h.key('Enter')
    await page.waitForURL(/search/)
    await h.hydrated()
    // The function's own line, from its start: the match sits in the middle of it. Not the first match: acme/kova is
    // this repository, and that is this file.
    await look(h, page.locator('mark').last(), 0, -220)
    await h.pause(1600)
  }),

  // The + beside a line, a comment, posted under it.
  'comment': b => scene(b, { name: 'comment', role: 'ALICE', context: alice, start: '/acme/website/pull/26?tab=files' }, async (page, h) => {
    await h.pause(400)
    const line = page.locator('[data-line-index]').filter({ hasText: 'staging' }).first()
    await h.hover(line)
    await h.pause(250)
    await h.click(page.locator('[data-utility-button]').first())
    await h.type(page.getByRole('textbox', { name: 'Comment on this line (markdown)' }), 'Clear and short. Ship it!', { delay: 45 })
    await h.click(page.getByRole('button', { name: 'Add single comment' }))
    await h.pause(1400)
  }),

  // Approved by gregor beforehand; squash and merge: merged.
  'merge': b => scene(b, { name: 'merge', role: 'ALICE', context: alice, start: '/acme/website/pull/26', setup: async (page, h) => {
    const api = await request.newContext({ baseURL: BASE })
    await api.post('/api/auth/login', { data: { login: 'gregor', password: 'demo-password' } })
    const r = await api.post('/api/repos/acme/website/pulls/26/review', { data: { state: 'approved', body: 'Looks good.' } })
    if (!r.ok())
      throw new Error(`approve: ${r.status()} ${await r.text()}`)
    await api.dispose()
    await h.go('/acme/website/pull/26')
    await page.getByText(/No conflicts with main/).evaluate(e => e.scrollIntoView({ block: 'center' }))
    await sleep(400)
  } }, async (page, h) => {
    await h.pause(500)
    await h.click(page.getByRole('button', { name: 'Squash and merge', exact: true }))
    await page.getByText(/merged it into/).waitFor()
    // The toast that says so, bottom right: the camera turns to it rather than leave it at the frame's edge.
    await look(h, page.locator('.v-snackbar__wrapper').filter({ hasText: 'Merged' }).first(), -60, -120)
    await h.pause(700)
    // Up to its title: the badge says Merged now (the page scrolls in its own box, not the window).
    const title = page.getByRole('heading', { name: /README: how deploys work/ }).first()
    await title.evaluate(e => e.scrollIntoView({ block: 'center', behavior: 'smooth' }))
    await h.pause(700)
    await look(h, title, 30)
    await h.pause(900)
  }),

  // The board in ten themes, light and dark in turn: each set (and the page reloaded) while the recording waits.
  'board-themes': b => scene(b, { name: 'board-themes', role: 'ALICE', context: alice, start: '/acme/website/board' }, async (page, h) => {
    const looks = [['kova', 'light'], ['catppuccin', 'dark'], ['nord', 'light'], ['tokyo', 'dark'], ['rosepine', 'light'], ['dracula', 'dark'], ['gruvbox', 'light'], ['solarized', 'dark'], ['forest', 'light'], ['midnight', 'dark']]
    for (const [theme, scheme] of looks) {
      await h.skip(async () => {
        await page.request.patch(`${BASE}/api/me`, { data: { theme } })
        await page.context().addCookies(['scheme', 'color-scheme'].map(name => ({ name, value: scheme, url: BASE })))
        await page.reload({ waitUntil: 'load' })
        await h.hydrated()
        await sleep(300)
      })
      await h.pause(700)
    }
  }),

  // Eight themes, one after another, quickly; then dark, and three more.
  'themes': b => scene(b, { name: 'themes', role: 'ALICE', context: alice, start: '/settings', setup: async page => {
    await page.getByRole('radio', { name: 'Nord', exact: true }).evaluate(e => e.scrollIntoView({ block: 'center' }))
    await sleep(400)
  } }, async (page, h) => {
    await h.pause(300)
    for (const name of ['Catppuccin', 'Nord', 'Tokyo Night', 'Rosé Pine', 'Dracula', 'Gruvbox', 'Solarized', 'Forest'])
      await h.click(page.getByRole('radio', { name, exact: true }), { pause: 180 })
    await h.click(page.getByRole('button', { name: /^Account menu/ }))
    await h.click(page.getByRole('button', { name: 'Dark', exact: true }), { pause: 150 })
    await page.keyboard.press('Escape')
    for (const name of ['Tokyo Night', 'Midnight', 'Catppuccin'])
      await h.click(page.getByRole('radio', { name, exact: true }), { pause: 300 })
    await h.pause(600)
  }),

  // Start timer: the clock runs in the header, on every page.
  'timer': b => scene(b, { name: 'timer', role: 'ALICE', context: alice, start: '/acme/website/issues/4' }, async (page, h) => {
    await h.pause(400)
    await h.click(page.getByRole('button', { name: 'Start timer' }))
    await h.hover(page.locator('header').first().getByText(/\d+:\d\d:\d\d/).first())
    await h.pause(2200)
  }),

  // Blame: who changed each line last.
  'blame': b => scene(b, { name: 'blame', role: 'ALICE', context: alice, start: '/acme/kova/blob/main/server/utils/pulls.ts' }, async (page, h) => {
    await h.pause(400)
    await h.click(page.getByRole('link', { name: 'Blame' }))
    await page.waitForURL(/\/blame\//)
    await h.hydrated()
    await h.pause(1800)
  }),

  // The blog's multi-line suggestion (left unapplied by the tour), applied in one click: the diff takes it in.
  'suggest': b => scene(b, { name: 'suggest', role: 'ALICE', context: alice, start: '/acme/website/pulls', setup: async (page, h) => {
    const href = await page.getByRole('link', { name: /^Blog: list and post pages/ }).first().getAttribute('href')
    await h.go(`${href}?tab=files`)
    await page.getByRole('treeitem', { name: 'index.vue' }).first().click()
    await page.getByRole('button', { name: 'Apply', exact: true }).first().evaluate(e => e.scrollIntoView({ block: 'center' }))
    await sleep(500)
  } }, async (page, h) => {
    await h.pause(400)
    const apply = page.getByRole('button', { name: 'Apply', exact: true }).first()
    await look(h, apply, -120, -300)
    await h.click(apply)
    await h.toast('Applied').waitFor()
    await look(h, h.toast('Applied'), -60, -120)
    await h.pause(1600)
  }),

  // A new issue on a public repository, ticked Confidential, opened: its page says so.
  'confidential-take': b => scene(b, { name: 'confidential-take', role: 'ALICE', context: alice, start: '/acme/website/issues/new' }, async (page, h) => {
    await h.pause(300)
    await h.type(h.field('Title'), 'Contact form lets anyone add mail headers', { delay: 28 })
    await h.click(page.getByRole('checkbox', { name: 'Confidential' }))
    await h.pause(500)
    await h.click(page.getByRole('button', { name: 'Open issue' }))
    await page.waitForURL(/\/issues\/\d+$/)
    await h.hydrated()
    await look(h, page.getByText('Confidential', { exact: true }).first(), 40)
    await h.pause(1800)
  }),

  // A subgroup made inside a subgroup: acme/clients gets one of its own.
  'subgroup': b => scene(b, { name: 'subgroup', role: 'ALICE', context: alice, start: '/acme/clients' }, async (page, h) => {
    await h.pause(500)
    await h.click(page.getByRole('link', { name: 'New subgroup' }))
    await page.waitForURL(/\/orgs\/new/)
    await h.hydrated()
    await h.type(h.field('Name'), 'retainers', { delay: 60 })
    await h.click(page.getByRole('button', { name: 'Create subgroup' }))
    await page.waitForURL(/\/acme\/clients\/retainers$/)
    await h.hydrated()
    await h.pause(1800)
  }),

  // Migrate: where from, a click each (a real migration needs a token and the internet; nothing leaves the machine).
  'migrate': b => scene(b, { name: 'migrate', role: 'ALICE', context: alice, start: '/new/migrate' }, async (page, h) => {
    await h.pause(400)
    for (const name of ['GitLab', 'Gitea or Forgejo', 'GitHub'])
      await h.click(page.getByRole('button', { name, exact: true }), { pause: 650 })
    await look(h, page.getByRole('textbox', { name: 'Access token' }), 0, -200)
    await h.pause(900)
  }),

  // A snippet: a title, a file, two lines, created.
  'snippet': b => scene(b, { name: 'snippet', role: 'ALICE', context: alice, start: '/snippets/new' }, async (page, h) => {
    await h.pause(300)
    await h.type(h.field('Title'), 'Deploy hook', { delay: 45 })
    await h.type(page.getByRole('textbox', { name: 'File name' }), 'deploy.sh', { delay: 50, clear: true })
    await h.click(page.locator('[data-line]').first(), { pause: 100 })
    h.keys.push({ t: h.rec.now(), d: 1.4 })
    await page.keyboard.type('#!/bin/sh\ndocker compose pull && docker compose up -d', { delay: 22 })
    await h.pause(300)
    await h.click(page.getByRole('button', { name: 'Create snippet' }))
    await page.waitForURL(/\/snippets\/\d+$/)
    await h.hydrated()
    await h.pause(1800)
  }),

  // Running it: the deploy guide's one command (docs/deploy.md); its output as docker prints it.
  'docker': b => scene(b, { name: 'docker', role: 'TERMINAL', setup: page => terminalPage(page) }, async (page, h) => {
    h.cursor.push([0, 460, 150])
    await h.pause(300)
    // Typing and its output: busy, the camera in close.
    h.keys.push({ t: h.rec.now(), d: 2.2 })
    await page.evaluate(() => window.__term.prompt())
    for (const c of 'docker compose up -d') {
      await page.evaluate(c => window.__term.type(c), c)
      await sleep(55)
    }
    await h.pause(300)
    await page.evaluate(() => window.__term.output('[+] Running 3/3\n <span class="g">✔</span> Network kova_default  <span class="g">Created</span>\n <span class="g">✔</span> Volume kova_data     <span class="g">Created</span>\n <span class="g">✔</span> Container kova       <span class="g">Started</span>'))
    h.cursor.push([+h.rec.now().toFixed(3), 460, 190])
    await h.pause(500)
    await page.evaluate(() => window.__term.prompt())
    await h.pause(1500)
  }),
}

const only = process.argv.slice(2)
const browser = await launch()
try {
  for (const [name, take] of Object.entries(TAKES)) {
    if (only.length && !only.includes(name))
      continue
    console.log(name)
    load()
    setScene(name)
    await take(browser)
  }
}
finally {
  await browser.close()
}
// Each take under its own name (lib.mjs numbers them, so a run of a few would overwrite others), merged into takes.json.
const made = JSON.parse(readFileSync(`${OUT}progress.json`, 'utf8')).clips
const kept = existsSync(`${OUT}takes.json`) ? JSON.parse(readFileSync(`${OUT}takes.json`, 'utf8')).clips : []
for (const c of made) {
  renameSync(c.file, `${OUT}${c.name}.mp4`)
  c.file = `${OUT}${c.name}.mp4`
}
const clips = [...kept.filter(k => !made.some(c => c.name === k.name)), ...made]
writeFileSync(`${OUT}takes.json`, JSON.stringify({ clips }, null, 1))
console.log(`${OUT}takes.json: ${clips.map(c => `${c.name} ${c.duration.toFixed(1)} s`).join(', ')}`)
