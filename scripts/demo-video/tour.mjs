// The whole Kova tour (env.sh record): sign in, code, history, issues, boards, a pull request reviewed and merged,
// editing in the browser, git and LFS from a terminal, CI on a runner, time tracking, notifications, settings,
// organizations, moving in, wiki and snippets, site administration, phones. The CI runs for real: act_runner in Docker
// (world.mjs). Recorded on the seed's demo data (scripts/seed.ts). Run a part with FROM=<scene> TO=<scene> (RESUME=1
// keeps the clips before FROM), against a server in the state that scene expects (CKPT=1 saves one before each scene:
// env.sh load tour-<scene>). DRY=1 records nothing and waits for nobody: after a change to the UI, first see that every
// step still finds what it clicks.
import { Buffer } from 'node:buffer'
import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { BASE, card, chapter, finish, launch, OUT, overlay, scene, setScene, sleep, terminalPage } from './lib.mjs'
import { as, CI_FILES, ciDone, commitInto, drawDesign, drawFaces, drawScreen, facts, KEY, keygen, kovaOnMain, PASSWORD, RUNNER, saveFacts, startRunner, STATE, state, terminal } from './world.mjs'

const SITE = 'acme/website'
const APP = 'acme/mobile-app'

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
// A scene that shows checks running holds their results back until it lets them go.
let ciGo = Promise.resolve()
function holdCi() {
  let go
  ciGo = new Promise(resolve => go = resolve)
  return go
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
    await Promise.all([sleep(3500), ciGo])
    for (const [context, description] of checks)
      await status(repo, payload.after, 'success', context, description)
  }
})
receiver.listen(3098, '127.0.0.1')

/**
 * Once per fresh server: everyone's face (alice puts hers up on camera) and session, her laptop's key, the website's
 * issue form, a changed picture and a conflict in pull requests, the outside CI's token and webhooks to it and the chat
 * (an admin's, as they're local), the app's workflow with its secret and variable. A runner, started again on every run.
 */
async function prepare(browser) {
  if (!facts.world) {
    await drawFaces(browser, ['alice'])
    kovaOnMain()
    const [alice, mira, bob, carol] = [await as('alice'), await as('mira'), await as('bob'), await as('carol')]
    await keygen()
    await alice.call('POST', '/me/keys', { title: 'laptop', key: readFileSync(`${KEY}.pub`, 'utf8') })

    commitInto(APP, { files: CI_FILES, message: 'CI: tests in two shards, then the bundle', who: 'bob' })
    for (const [name, value, secret] of [['STORE_TOKEN', 'st_8f3a61c0d29b4e77', true], ['API_URL', 'https://store.acme.test', false]])
      await alice.call('POST', `/repos/${APP}/actions/secrets`, { name, value, secret })

    commitInto(SITE, {
      files: {
        '.github/ISSUE_TEMPLATE/bug.yml': `name: Bug report
description: Something on the site doesn't work
labels: [bug]
body:
  - type: input
    id: page
    attributes:
      label: Which page
      placeholder: /contact
    validations:
      required: true
  - type: dropdown
    id: browser
    attributes:
      label: Browser
      options: [Chrome, Firefox, Safari]
  - type: textarea
    id: what
    attributes:
      label: What happens
    validations:
      required: true
`,
        '.github/CODEOWNERS': '/design/ @hana\n',
        'design/booking.png': await drawScreen(browser, false),
      },
      message: 'Questions for bug reports, and who looks after the designs',
      who: 'alice',
    })
    commitInto(SITE, { branch: 'design/booking', files: { 'design/booking.png': await drawScreen(browser, true) }, message: 'The booking screen in the new colours', who: 'carol' })
    facts.picture = (await carol.call('POST', `/repos/${SITE}/pulls`, { title: 'The booking screen in the new colours', body: 'As Hana drew it.', head: 'design/booking', base: 'main' })).number
    // main gets the phone number in the footer, bob's branch from before it the hours.
    const footer = line => `<template>\n  <footer>\n    <p>Acme Studio · Trubarjeva 10, Ljubljana</p>\n    <p>${line}</p>\n  </footer>\n</template>\n`
    commitInto(SITE, { files: { 'components/SiteFooter.vue': footer('+386 1 234 56 78') }, message: 'Phone number in the footer', who: 'carol' })
    commitInto(SITE, { branch: 'footer-hours', from: 'origin/main~1', files: { 'components/SiteFooter.vue': footer('Mon–Fri 9:00–17:00') }, message: 'Opening hours in the footer', who: 'bob' })
    facts.conflict = (await bob.call('POST', `/repos/${SITE}/pulls`, { title: 'Opening hours in the footer', body: 'The client asked for them on every page.', head: 'footer-hours', base: 'main' })).number

    facts.ciToken = (await alice.call('POST', '/me/tokens', { name: 'Woodpecker CI' })).token
    for (const [repo, url, format, events] of [
      [SITE, `${HOOKS}/ci`, 'github', ['push', 'pull_request']],
      [SITE, `${HOOKS}/discord`, 'discord', ['push', 'issues', 'issue_comment', 'pull_request']],
      [APP, `${HOOKS}/discord`, 'discord', ['push', 'issues', 'pull_request']],
    ])
      await mira.call('POST', `/repos/${repo}/hooks`, { url, events, format })
    facts.world = true
    saveFacts()
  }
  await startRunner((await as('mira')).api)
}

/** A chat channel (a stand-in, not Discord's own look) with the webhook's messages; window.__chat(i) shows the i-th. */
async function chatPage(page, messages) {
  const esc = s => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c])
  // Every other piece between ``` is code (the first word its language), the rest text with `code` and [links](…).
  const md = s => esc(s.split('\n').slice(0, 3).join('\n')).split('```').map((part, i) => i % 2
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
    <div class="phone"><div class="screen"><iframe id="right" src="${BASE}/${SITE}/board"></iframe></div></div>
  </body></html>`)
  await page.addScriptTag({ content: `(${overlay})()` })
  for (const frame of page.mainFrame().childFrames()) {
    await frame.waitForLoadState('load')
    await frame.waitForFunction(() => document.getElementById('__nuxt')?.__vue_app__?.$nuxt?.isHydrating === false, null, { timeout: 30_000 })
  }
  await sleep(1500)
}

// ─── the scenes ───

const who = user => ({ role: user.toUpperCase(), state: state(user) })
const tab = (page, name) => page.getByRole('tab', { name: new RegExp(`^${name}\\b`) })
/** A part of the settings, in the list beside them. */
const part = (page, name) => page.getByRole('navigation', { name: 'Settings' }).or(page.locator('main nav')).getByRole('link', { name, exact: true }).first()
const menuItem = (page, name) => page.locator('.v-overlay--active .v-list-item').filter({ hasText: name }).first()
/** A field of an issue's sidebar, by the heading over it (its combobox is named by its value). */
const side = (page, heading) => page.getByRole('complementary').locator('.v-input').nth(['Assignees', 'Labels', 'Milestone'].indexOf(heading)).locator('.v-field').first()
const markdown = page => page.getByRole('textbox', { name: /^Markdown/ }).or(page.locator('main textarea')).first()
const column = (page, name) => page.locator('main section').filter({ has: page.locator('header span', { hasText: new RegExp(`^${name}$`) }) }).first()
const boardRow = page => page.locator('main .overflow-x-auto:has(section)').first()
const issueCard = (page, n) => page.locator(`[data-drag="card"][data-key="${n}"]`)

const scenes = {
  async intro(b) {
    chapter('Intro')
    await card(b, {
      kicker: 'Kova · a tour, December 2026',
      title: 'A lightweight self-hosted git forge, with a UI people enjoy using',
      say: 'This is Kova: a lightweight self-hosted git forge, with a UI people enjoy using.',
      subtitle: 'Code, pull requests with review, CI on your own runners, issues on boards, time tracking, wikis and snippets;\nrepositories brought over from GitHub, GitLab, Gitea and Forgejo. Recorded on demo data.',
      ms: 7000,
    })
  },

  async signin(b) {
    chapter('1 · Sign in and home')
    await scene(b, { name: 'signin', role: 'ALICE', start: '/login', context: { storageState: undefined } }, async (page, h) => {
      await h.say('Alice runs Acme Studio, a small web agency. Her team keeps its code on its own Kova.', 1500)
      await h.say('A password, a passkey, or an account elsewhere: GitHub, Google, or the company\'s single sign-on.')
      await h.hover(page.getByRole('button', { name: 'Sign in with a passkey' }))
      await h.pause(900)
      await h.hover(page.getByRole('link', { name: 'Continue with Acme SSO' }))
      await h.pause(1000)
      await h.type(h.field('Username or email'), 'alice', { delay: 80 })
      await h.type(h.field('Password'), PASSWORD, { delay: 40 })
      await h.click(page.getByRole('button', { name: 'Sign in', exact: true }))
      await page.waitForURL(u => u.pathname === '/')
      await h.hydrated()
      await h.say('Home: what happens in the repositories she watches. Issues, reviews, merges, releases.', 3000)
      await h.scroll(450, 1600)
      await h.top()
      await h.say('Her repositories, and her organizations on the left.')
      await h.click(tab(page, 'Repositories'))
      await h.pause(2200)
    })
  },

  async repo(b) {
    chapter('2 · A repository')
    await scene(b, { name: 'repo', ...who('alice'), start: '/explore' }, async (page, h) => {
      await h.say('Explore: the repositories, organizations and people on this server.', 1500)
      await h.click(tab(page, 'People'))
      await h.pause(1500)
      await h.click(tab(page, 'Repositories'))
      await h.say('acme/kova is Kova\'s own source: a real repository with a real history.')
      await h.click(page.getByRole('link', { name: /^acme\/kova/ }).first())
      await page.waitForURL(/\/acme\/kova$/)
      await h.hydrated()
      await h.say('The whole tree on the left, each file with its last commit, the README under them.', 2500)
      await h.show(page.getByRole('button', { name: 'Contents' }).first(), { block: 'start' })
      await h.pause(1200)
      await h.say('A long README gets a table of contents.')
      await h.click(page.getByRole('button', { name: 'Contents' }).first())
      await h.pause(1300)
      await h.click(page.locator('.v-overlay--active .v-list-item').nth(3))
      await h.pause(2000)
      await h.top()
      await h.say('Clone over HTTP with a password or token, or over SSH with a key.')
      await h.click(page.getByRole('button', { name: 'Clone', exact: true }))
      await h.pause(1200)
      await h.click(page.getByRole('button', { name: 'SSH', exact: true }))
      await h.pause(1600)
      await page.keyboard.press('Escape')
      await h.say('Star it, fork it, or watch it to hear about its issues and pull requests.')
      await h.click(page.getByRole('button', { name: /^\d+ stars?$/ }))
      await h.pause(1500)
    })
  },

  async code(b) {
    chapter('3 · Browsing code')
    await scene(b, { name: 'code', ...who('alice'), start: '/acme/kova' }, async (page, h) => {
      await h.say('The tree holds every file of the commit, thousands at once. Type to find one.', 800)
      await h.type(page.getByPlaceholder('Search…').first(), 'pulls.ts', { delay: 90 })
      await h.pause(1000)
      await h.click(page.getByRole('treeitem', { name: 'pulls.ts' }).first())
      await page.waitForURL(/blob\/main\/server\/utils\/pulls\.ts/)
      await page.locator('[data-column-number="1"]').first().waitFor()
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
      await h.pause(2300)
      await h.say('Ctrl+K goes anywhere: a file, a branch, an issue, a person.')
      await h.key('Control+k')
      await page.keyboard.type('board card', { delay: 110 })
      await h.pause(1200)
      await h.click(menuItem(page, 'components/BoardCard.vue'))
      await page.waitForURL(/\/blob\/.*BoardCard/)
      await h.hydrated()
      await h.pause(1500)
      await h.say('A setting, too, by what it does.')
      await h.key('Control+k')
      await page.keyboard.type('two-factor', { delay: 90 })
      await h.pause(2200)
      await page.keyboard.press('Escape')
      await h.pause(400)
      await h.say('Or the code itself: git grep at any branch, every match with its lines.')
      await h.key('Control+k')
      await page.keyboard.type('refMoved', { delay: 110 })
      await h.pause(700)
      await h.key('Enter')
      await page.waitForURL(/\/search/)
      await h.hydrated()
      await h.pause(2500)
      await h.scroll(500, 1600)
    })
  },

  async history(b) {
    chapter('4 · History, comparing, insights, releases')
    await scene(b, { name: 'commits', ...who('alice'), start: '/acme/kova' }, async (page, h) => {
      await h.say('The history: commits by day, with their checks, and a search through their messages.', 300)
      await h.click(tab(page, 'Commits'))
      await page.waitForURL(/\/commits/)
      await h.hydrated()
      await h.pause(1500)
      await h.scroll(450, 1500)
      await h.top()
      await h.say('A commit: the files it changed as a tree, beside every diff. Side by side or unified, remembered.')
      await h.go('/acme/kova/commits/main?q=windowed')
      await h.click(page.locator('main a[href*="/commit/"]').first())
      await page.waitForURL(/\/commit\//)
      await page.locator('[data-column-number]').first().waitFor()
      await h.pause(1500)
      await h.click(page.getByRole('button', { name: 'Unified' }))
      await h.pause(1500)
      await h.click(page.getByRole('button', { name: 'Split' }))
      await h.pause(1200)
      await h.say('Any two branches, tags or commits compare the same way: here, everything between two releases.')
      await h.go('/acme/kova/compare/v0.3.0...v0.4.0')
      await h.pause(3000)
      await h.scroll(420, 2000)
      await h.say('Insights: what was merged and closed, commits a week, and who made them.')
      await h.go('/acme/kova/insights')
      await h.pause(1500)
      await h.click(page.getByRole('button', { name: 'Year', exact: true }))
      await h.pause(1800)
      await h.scroll(300, 1500)
    })
    await scene(b, { name: 'refs', ...who('alice'), start: `/${SITE}/branches` }, async (page, h) => {
      await h.say('Branches: how far each one is ahead of main and behind it, and its pull request.', 3000)
      await h.say('Releases: notes in markdown and files to download.')
      await h.go(`/${SITE}/releases`)
      await h.pause(2500)
      await h.say('For a new one, Kova writes the notes itself, from the pull requests merged since the last.')
      await h.click(page.getByRole('button', { name: 'New release' }))
      await h.type(h.field('Tag', h.dialog()), 'v1.1.0', { delay: 80 })
      await page.keyboard.press('Tab')
      await h.click(page.getByRole('button', { name: 'Write them from what was merged' }))
      await h.pause(2500)
      await h.click(h.dialog().getByRole('button', { name: 'Cancel' }))
      await h.pause(600)
    })
  },

  async issues(b) {
    chapter('5 · Issues')
    await scene(b, { name: 'issues', ...who('alice'), start: `/${SITE}/issues` }, async (page, h) => {
      await h.say('Issues: labels, milestones, the people on them, and the time spent so far.', 2200)
      await h.say('Filters live in the URL, so a view can be bookmarked or sent to someone.')
      await h.click(page.getByRole('button', { name: 'Label', exact: true }))
      await h.click(menuItem(page, 'bug'))
      await h.pause(700)
      await page.keyboard.press('Escape')
      await h.pause(1500)
      await h.go(`/${SITE}/issues`)
      await h.say('Several at once: pick them, then label, assign, close or plan them together.')
      await h.click(page.getByRole('button', { name: 'Change several at once' }))
      for (const n of [19, 18, 10])
        await h.click(page.getByRole('checkbox', { name: `Pick #${n}`, exact: true }), { pause: 150, force: true })
      await h.pause(400)
      await h.click(page.getByRole('toolbar', { name: 'Change what\'s picked' }).getByRole('button', { name: 'Milestone' }))
      await h.click(menuItem(page, 'v1.1: dark mode and blog'))
      await h.pause(1800)
      await h.click(page.getByRole('button', { name: 'Done', exact: true }))
      await h.say('Milestones: due dates, and how far along each one is.')
      await h.click(page.getByRole('link', { name: 'Milestones' }))
      await page.waitForURL(/\/milestones/)
      await h.hydrated()
      await h.pause(2500)
      await h.say('An issue: markdown and comments, its people, labels and milestone, and time against the estimate.')
      await h.go(`/${SITE}/issues/2`)
      await h.pause(2500)
      await h.scroll(350, 1500)
      await h.top()
    })
    await scene(b, { name: 'new-issue', ...who('alice'), start: `/${SITE}/issues` }, async (page, h) => {
      await h.say('A repository can ask its own questions: GitHub\'s issue forms work as they are.', 300)
      await h.click(page.getByRole('link', { name: 'New issue' }))
      await page.waitForURL(/\/issues\/new/)
      await h.hydrated()
      await h.pause(2800)
      await h.say('This one starts blank: the client wants visitors to get a copy of their message.')
      await h.click(page.getByText('Blank', { exact: true }))
      await h.type(h.field('Title'), 'Contact form: send the visitor a copy of their message', { delay: 28 })
      // The editor goes on with a list by itself.
      await h.type(markdown(page), 'Visitors should get a copy of what they sent, so they know it arrived.\n\n- [ ] Email with their message\nSent from `server/api/contact.post.ts`\nAt most one copy a minute per address', { delay: 12 })
      await h.click(h.box('Labels'))
      await h.click(h.option('feature'))
      await page.keyboard.press('Escape')
      await h.click(h.box('Assignees'))
      await h.click(h.option('bob', false))
      await page.keyboard.press('Escape')
      await h.pause(500)
      await h.click(page.getByRole('button', { name: 'Open issue' }))
      await page.waitForURL(/\/issues\/\d+$/)
      await h.hydrated()
      facts.issue = Number(page.url().match(/(\d+)$/)[1])
      saveFacts()
      await h.say('Its tasks tick right in the text, for anyone who may edit it.', 800)
      await h.click(page.locator('input[type=checkbox][data-line]').first())
      await h.pause(1300)
      await h.say('A milestone and an estimate, in the sidebar.')
      await h.click(side(page, 'Milestone'))
      await h.click(h.option('v1.1: dark mode and blog'))
      await h.type(page.getByRole('textbox', { name: 'Estimate' }), '3h', { delay: 120 })
      await page.keyboard.press('Enter')
      await h.pause(1000)
      await h.say('An @mention tells carol, in Kova and by email. Ctrl+Enter sends.')
      await h.type(page.getByRole('textbox', { name: 'Leave a comment' }), '@carol which SMTP settings does the client\'s host need?', { delay: 28 })
      await h.key('Control+Enter')
      await h.pause(2200)
    })
    await scene(b, { name: 'issue-menu', ...who('alice'), start: `/${SITE}/issues/new`, setup: async (page, h) => {
      await h.go(`/${SITE}/issues/${facts.issue}`)
    } }, async (page, h) => {
      await h.say('Less common actions wait in its menu, out of the way until someone needs them.', 800)
      await h.click(page.getByRole('button', { name: 'More', exact: true }).first())
      await h.pause(2200)
      await h.say('It waits for another issue: lists and boards mark it blocked until that one is closed.')
      await h.click(menuItem(page, 'Blocked by…'))
      await h.type(page.getByRole('combobox', { name: 'Title, number or owner/name#12' }), 'newsletter', { delay: 90 })
      await h.click(menuItem(page, 'Newsletter sign-up in the footer'))
      await h.pause(1800)
      await h.say('A branch for the issue, named after it and listed on it.')
      await h.click(page.getByRole('button', { name: 'More', exact: true }).first())
      await h.click(menuItem(page, 'Create a branch'))
      await h.pause(1000)
      await h.click(h.dialog().getByRole('button', { name: /^Create/ }).last())
      await h.pause(2200)
      await h.say('It can also repeat every week or month, move to another repository, or be confidential: for security reports, say.')
      await h.click(page.getByRole('button', { name: 'More', exact: true }).first())
      await h.hover(menuItem(page, 'Repeat…'))
      await h.pause(700)
      await h.hover(menuItem(page, 'Move to another repository'))
      await h.pause(700)
      await h.click(menuItem(page, 'Make it confidential'))
      await h.pause(2200)
      await h.click(page.getByRole('button', { name: 'More', exact: true }).first())
      await h.click(menuItem(page, 'Make it visible'))
      await h.pause(600)
    })
  },

  async board(b) {
    chapter('6 · Kanban boards')
    await scene(b, { name: 'board', ...who('alice'), start: `/${SITE}/board` }, async (page, h) => {
      await h.say('The board: every open issue in a column, with its labels, people and time against the estimate.', 2500)
      await h.say('Drag a card: it lifts, a gap opens where it would land, the other cards slide aside.')
      await h.drag(issueCard(page, 9), issueCard(page, 2), { at: { x: 0.5, y: 0.2 } })
      await h.pause(1500)
      await boardRow(page).evaluate(e => e.scrollTo({ left: e.scrollWidth, behavior: 'smooth' }))
      await h.say('Dropped in the last column, an issue is closed. Dragged out again, it opens.')
      await h.pause(900)
      await h.drag(issueCard(page, 9), column(page, 'Done').locator('[data-drag="card"]').first(), { at: { x: 0.5, y: 0.2 } })
      await h.pause(1800)
      await boardRow(page).evaluate(e => e.scrollTo({ left: 0, behavior: 'smooth' }))
      await h.pause(700)
      await h.say('Columns move by their header; add, rename and delete them in their menu.')
      await h.drag(column(page, 'To do').locator('header span').first(), column(page, 'Backlog').locator('header'), { at: { x: 0.15, y: 0.5 } })
      await h.pause(1500)
      await h.say('Filter by words, labels or people, or only yours. It runs on the server and stays in the URL.')
      await h.type(page.getByRole('textbox', { name: 'Filter by title, label, person' }), 'contact', { delay: 110 })
      await h.pause(1800)
      await h.type(page.getByRole('textbox', { name: 'Filter by title, label, person' }), '', { delay: 0, clear: true })
      await h.pause(900)
      await h.say('No mouse? Every card has a menu: up, down, or to any column. On phones too.')
      await h.click(page.getByRole('button', { name: /^Move #\d+/ }).first())
      await h.pause(2000)
      await page.keyboard.press('Escape')
      await h.pause(500)
    })
    await scene(b, { name: 'org-board', ...who('alice'), start: '/acme?tab=board' }, async (page, h) => {
      await h.say('The organization\'s board: all of Acme\'s repositories side by side, lined up by column name.', 2800)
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
      await h.pause(1200)
    })
  },

  async pull(b) {
    chapter('7 · A pull request, reviewed and merged')
    await scene(b, { name: 'pull', ...who('alice'), start: `/${SITE}/pulls` }, async (page, h) => {
      await h.say('Pull requests, with their checks and reviews. Drafts, too.', 1800)
      await h.click(page.getByRole('link', { name: /Dark mode toggle/ }).first())
      await page.waitForURL(/\/pull\/23/)
      await h.hydrated()
      await h.say('Carol\'s dark mode toggle. A pull request is an issue with a branch: comments, labels, people and time work the same.', 2200)
      await h.say('Its checks come from an outside CI. main\'s rules: one approval and a green ci/test before it merges.')
      await h.show(page.getByText(/No conflicts with main/))
      await h.pause(3000)
      await h.top()
      await h.say('"Fixes #2" in its text closes the Dark mode issue once it merges.')
      await h.click(page.getByRole('button', { name: 'Edit', exact: true }))
      await h.click(page.locator('main textarea').first())
      await page.keyboard.press('Control+End')
      await page.keyboard.type('\n\nFixes #2', { delay: 60 })
      await h.pause(600)
      await h.click(page.getByRole('button', { name: 'Save', exact: true }).first())
      await h.pause(1500)
    })
    await scene(b, { name: 'review', ...who('alice'), start: `/${SITE}/pull/23?tab=files` }, async (page, h) => {
      await h.say('Files changed: the diff beside its tree, each file ticked Viewed as you go.', 1500)
      await h.say('The + in the gutter comments on a line, or dragged, on several. "Suggest a change" puts them in, ready to edit.')
      const line = page.locator('[data-line-index]').filter({ hasText: 'button' }).first()
      await h.hover(line)
      await h.pause(400)
      await h.click(page.locator('[data-utility-button]').filter({ visible: true }).first())
      await h.click(page.getByRole('button', { name: 'Suggest a change' }))
      await h.pause(1200)
      // The button keeps the focus: back into the text, or Enter presses it again.
      await h.click(page.getByRole('textbox', { name: 'Comment on this line (markdown)' }), { pause: 100 })
      await page.keyboard.press('Control+A')
      await page.keyboard.type('Both, as you said:\n```suggestion\n  <button :aria-pressed="dark" aria-label="Dark mode" @click="dark = !dark">{{ dark ? \'Light\' : \'Dark\' }}</button>\n```', { delay: 16 })
      await h.pause(600)
      await h.click(page.getByRole('button', { name: 'Add single comment' }))
      await h.say('The suggestion shows as a change. Apply commits it to carol\'s branch.', 2200)
      const go = holdCi()
      await h.click(page.getByRole('button', { name: 'Apply', exact: true }).first())
      await h.toast('Applied').waitFor()
      await h.pause(1200)
      await h.click(tab(page, 'Conversation'))
      await h.say('The CI heard the push through a webhook: its checks run again on the new commit.')
      // The checks arrive a moment later: the wait and the reload are left out.
      await h.skip(async () => {
        await sleep(2500)
        await page.reload()
        await h.hydrated()
      })
      await h.show(page.getByText(/No conflicts with main/))
      await h.pause(2200)
      await h.say('No need to wait for them: squash when ready, and it merges by itself.')
      await h.click(page.getByRole('button', { name: 'How to merge' }))
      await h.click(menuItem(page, 'Squash and merge'))
      await h.click(page.getByRole('button', { name: 'Squash when ready' }))
      await h.pause(1800)
      await h.skip(async () => {
        go()
        await page.getByText(/merged it into/).waitFor({ timeout: 60_000 })
      })
      await h.say('The checks went green, it merged, and "Fixes #2" closed the issue.')
      await h.show(page.getByText(/merged it into/))
      await h.pause(1500)
      await h.go(`/${SITE}/issues/2`)
      await h.pause(2500)
    })
    await scene(b, { name: 'picture', ...who('alice'), start: `/${SITE}/pull/${facts.picture}?tab=files` }, async (page, h) => {
      await h.say('Pictures have a diff of their own: side by side, or one over the other under a line to drag.', 800)
      await h.click(page.getByRole('button', { name: 'Compare the pictures' }))
      await h.pause(1200)
      await h.click(page.getByRole('button', { name: 'Swipe', exact: true }))
      await h.pause(300)
      const picture = await page.locator('.v-overlay--active .picture').boundingBox()
      const y = picture.y + picture.height * 0.62
      await h.glide(picture.x + picture.width / 2, y)
      await page.mouse.down()
      await h.glide(picture.x + picture.width * 0.95, y, { slow: 3 })
      await h.glide(picture.x + picture.width * 0.05, y, { slow: 4.5 })
      await h.glide(picture.x + picture.width * 0.5, y, { slow: 2.6 })
      await page.mouse.up()
      await h.pause(1000)
      await h.click(page.getByRole('button', { name: 'Close', exact: true }).last())
      await h.say('The CODEOWNERS file says who looks after which files, so hana was asked for a review as it opened.')
      await h.click(tab(page, 'Conversation'))
      await h.pause(2500)
    })
    await scene(b, { name: 'conflicts', ...who('alice'), start: `/${SITE}/pull/${facts.conflict}` }, async (page, h) => {
      await h.say('Bob added opening hours to the footer, where main now has the phone number. They conflict.', 1500)
      await h.click(tab(page, 'Conflicts'))
      await h.pause(1500)
      await h.say('Settled right here: each conflict keeps one side, the other, or both. A merge commit goes onto his branch.')
      await h.click(page.getByRole('button', { name: 'Accept both' }).first())
      await h.pause(1500)
      await h.click(page.getByRole('button', { name: 'Commit the merge' }))
      await h.toast('Merged main into').waitFor()
      await h.pause(1800)
    })
    await scene(b, { name: 'revert', ...who('alice'), start: `/${SITE}/pulls?state=closed` }, async (page, h) => {
      await h.say('Changed your mind about a merged pull request? Revert opens a new one that undoes it.', 1200)
      await h.click(page.getByRole('link', { name: /Case studies page/ }).first())
      await page.waitForURL(/\/pull\/\d+$/)
      await h.hydrated()
      const was = page.url()
      await h.show(page.getByRole('button', { name: 'Revert' }))
      await h.pause(900)
      await h.click(page.getByRole('button', { name: 'Revert' }))
      await page.waitForURL(u => /\/pull\/\d+$/.test(u.pathname) && u.href !== was)
      await h.hydrated()
      await h.pause(1200)
      await h.click(tab(page, 'Files changed'))
      await h.pause(2500)
    })
  },

  async edit(b) {
    chapter('8 · Editing in the browser')
    await scene(b, { name: 'edit', ...who('alice'), start: `/${SITE}/blob/main/README.md` }, async (page, h) => {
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
      await h.say('Its commits, the diff, and whether it merges cleanly.', 2000)
      await h.click(page.getByRole('button', { name: 'Open pull request' }))
      await page.waitForURL(/\/pull\/\d+/)
      await h.hydrated()
      await h.pause(2000)
    })
    await scene(b, { name: 'tree', ...who('alice'), start: `/${APP}` }, async (page, h) => {
      await h.say('The tree has a menu on right click: edit, new file, upload, rename or move, delete, history.', 300)
      await h.click(page.getByRole('treeitem', { name: 'src', exact: true }).first())
      await h.click(page.getByRole('treeitem', { name: 'push.ts' }).first(), { button: 'right' })
      await h.pause(2300)
      await page.keyboard.press('Escape')
      await h.say('Files and folders drag onto a folder: one commit moves them all, straight to the branch or as a pull request.')
      await h.drag(page.getByRole('treeitem', { name: 'push.ts' }).first(), page.getByRole('treeitem', { name: 'views' }).first())
      await h.pause(2200)
      await h.click(h.dialog().getByRole('button', { name: 'Cancel' }))
      await h.pause(900)
    })
  },

  async terminal(b) {
    chapter('9 · Plain git and LFS from a terminal')
    const design = await drawDesign(b)
    const dir = `${OUT}term/`
    rmSync(dir, { recursive: true, force: true })
    mkdirSync(dir, { recursive: true })
    await scene(b, { name: 'terminal', role: 'TERMINAL', setup: page => terminalPage(page) }, async (page, h) => {
      const term = terminal(page, h, dir)
      await h.say('The same repositories over SSH, with her laptop\'s key. Plain git, nothing to install.', 600)
      await term.run('git clone ssh://git@localhost:2225/acme/mobile-app.git')
      await term.run('cd mobile-app')
      await term.run('git switch -c fix/push-prompt')
      await h.say('She fixes the Android 14 push prompt (issue #1) in her editor…', 1200)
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
      await h.say('Kova answers the push with a link that opens the pull request.')
      await term.run('git push -u origin fix/push-prompt')
      await h.pause(2500)
    })
    await scene(b, { name: 'after-push', ...who('alice'), start: `/${APP}` }, async (page, h) => {
      await h.say('So does the repository\'s page, until the branch has one.', 1200)
      await h.click(page.getByRole('link', { name: 'Open a pull request' }).first())
      await page.waitForURL(/\/compare\//)
      await h.hydrated()
      await h.pause(1200)
      await h.type(h.field('Title'), 'Ask for the push permission on Android 13+', { delay: 28, clear: true })
      await h.click(page.getByRole('button', { name: 'Open pull request' }))
      await page.waitForURL(/\/pull\/\d+$/)
      await h.hydrated()
      facts.push = Number(page.url().match(/(\d+)$/)[1])
      saveFacts()
      await h.pause(1500)
      await h.say('The design lives in LFS; Kova shows the picture, not the pointer git keeps.')
      await h.go(`/${APP}/blob/fix/push-prompt/design/booking-screen.png`)
      await h.pause(2800)
      await h.say('The app\'s CI has already started on her push…')
      await h.go(`/${APP}/pull/${facts.push}`)
      await h.show(page.getByText(/No conflicts with main/))
      await h.pause(1500)
      await h.skip(async () => {
        await ciDone(page, APP)
        await page.reload()
        await h.hydrated()
        await h.show(page.getByText(/No conflicts with main/))
      })
      await h.say('…and says yes. Merged.')
      await h.click(page.getByRole('button', { name: /^(Squash and merge|Create a merge commit)$/ }))
      await page.getByText(/merged it into/).waitFor()
      await h.pause(1500)
      await h.say('And issue #1 closed itself, with a link to the commit that did it.')
      await h.go(`/${APP}/issues/1`)
      await h.pause(2200)
    })
  },

  async actions(b) {
    chapter('10 · Actions: CI on runners of your own')
    await scene(b, { name: 'actions', ...who('alice'), start: `/${APP}/actions`, setup: async (page, h) => {
      await ciDone(page, APP)
      await h.go(`/${APP}/actions`)
    } }, async (page, h) => {
      await h.say('That was Actions: GitHub\'s workflow files, run by Kova on its own runners.', 2000)
      await h.click(page.locator('main a[href*="/actions/runs/"]').first())
      await page.waitForURL(/\/actions\/runs\/\d+/)
      await h.hydrated()
      await h.say('Two test jobs from a matrix, then a build that needs both. Every step keeps its log.')
      await h.click(page.getByText('Unit tests', { exact: true }).first())
      await h.pause(2300)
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
      await h.skip(() => page.getByText('Unit tests', { exact: true }).first().waitFor({ timeout: 180_000 }))
      await h.pause(3000)
      await h.skip(async () => {
        await ciDone(page, APP, number, 'test (1)')
        await ciDone(page, APP, number, 'test (2)')
      })
      await h.say('The build: the channel from the input, and the store\'s token, a secret, masked in the log.')
      await h.click(page.getByRole('link', { name: /^build\b/ }))
      await h.skip(() => ciDone(page, APP, number, 'build'))
      const log = page.getByText(/Bearer \*\*\*/)
      if (!await log.isVisible())
        await h.click(page.getByText('Bundle', { exact: true }))
      await h.show(log)
      await h.pause(2800)
      await h.say('Pull requests from forks run too, once someone who can write lets them: without the secrets.')
      await h.go(`/${APP}/settings?tab=ci`)
      await h.pause(2800)
    })
  },

  async time(b) {
    chapter('11 · Time tracking')
    await scene(b, { name: 'time', ...who('bob'), start: `/${SITE}/issues/4` }, async (page, h) => {
      await h.say('Bob, a developer at Acme. His stopwatch has been running on this issue; it shows in the header on every page.', 1000)
      await h.hover(page.locator('header').first().getByText(/\d+:\d\d:\d\d/).first())
      await h.pause(1600)
      await h.say('Stop it, and the time goes on the issue: spent against the estimate, per person.')
      await h.click(page.getByRole('button', { name: /^Stop/ }).last())
      await h.pause(2000)
      await h.say('Time added by hand: from–to, or just how long, with a note.')
      await h.click(page.getByRole('button', { name: 'Add time worked' }))
      await h.type(h.field('Or how long'), '45m', { delay: 90 })
      await h.type(h.field('What was done (optional)'), 'Lighthouse report for the client', { delay: 30 })
      await h.click(h.dialog().getByRole('button', { name: 'Save' }))
      await h.pause(1800)
    })
    await scene(b, { name: 'time-report', ...who('bob'), start: '/time' }, async (page, h) => {
      await h.say('The report covers every repository he works on: by person, issue, repository or day.', 2000)
      await h.click(page.getByRole('button', { name: 'Issue', exact: true }))
      await h.pause(1600)
      await h.click(page.getByRole('button', { name: 'Day', exact: true }))
      await h.pause(1600)
      await h.say('This week, last month, a year, or any dates. An hourly rate turns it into an invoice; CSV for the rest.')
      await h.click(page.getByText('Last month', { exact: true }))
      await h.click(page.getByRole('button', { name: 'Person', exact: true }))
      await h.type(page.getByRole('textbox', { name: 'Hourly rate' }), '45', { delay: 120 })
      await h.pause(1500)
      await h.hover(page.getByRole('button', { name: 'CSV' }).or(page.getByRole('link', { name: 'CSV' })).first())
      await h.pause(1500)
    })
  },

  async notifications(b) {
    chapter('12 · Notifications')
    await scene(b, { name: 'notifications', ...who('carol'), start: '/' }, async (page, h) => {
      await h.say('Carol\'s bell: one notification per issue, for what she wrote, is on, was mentioned in, or watches.', 1000)
      await h.click(page.getByRole('link', { name: /^Notifications/ }).or(page.getByRole('button', { name: /^Notifications/ })).first())
      await h.pause(1800)
      if (!page.url().includes('/notifications'))
        await h.go('/notifications')
      await h.pause(1500)
      await h.say('Alice mentioned her. Opening it marks it read.')
      await h.click(page.getByRole('link', { name: /Contact form: send the visitor/ }).first())
      await page.waitForURL(new RegExp(`/issues/${facts.issue}`))
      await h.hydrated()
      await h.type(page.getByRole('textbox', { name: 'Leave a comment' }), 'Port 587 with STARTTLS. I\'ll put the login in the vault.', { delay: 28 })
      await h.key('Control+Enter')
      await h.pause(1800)
      await h.say('By email too, if she likes, and as a push on her phone or laptop, even with Kova closed.')
      await h.go('/settings')
      await h.show(page.getByText('Notifications', { exact: true }).last(), { block: 'start' })
      await h.pause(2500)
    })
  },

  async repoSettings(b) {
    chapter('13 · Repository settings, rules, webhooks')
    await scene(b, { name: 'repo-settings', ...who('alice'), start: `/${SITE}/settings` }, async (page, h) => {
      await h.say('A repository\'s settings, in parts: its description and topics, who gets in, its branches.', 1500)
      await h.click(part(page, 'Access'))
      await h.pause(700)
      await h.say('Collaborators: people from outside the organization, each with a role here.')
      await h.click(h.box('Person'))
      await page.keyboard.type('fra', { delay: 120 })
      await h.click(h.option('frank', false))
      await h.choose('Role', 'Read', { exact: false })
      await h.click(page.getByRole('button', { name: 'Add', exact: true }))
      await h.pause(1500)
      await h.say('Protected branches: who may push and merge, the approvals and checks it takes, code owners, resolved threads.')
      await h.click(part(page, 'Branches and tags'))
      await h.pause(700)
      await h.click(page.getByRole('button', { name: 'Edit main', exact: true }))
      await h.pause(700)
      await h.click(page.getByLabel('Code owners approve their files'))
      await h.pause(700)
      await h.click(page.getByLabel('All review threads are resolved'))
      await h.pause(700)
      await h.click(page.getByRole('button', { name: 'Protect', exact: true }).first())
      await h.pause(1500)
      await h.say('Push mirrors: a copy on GitHub or GitLab gets every branch and tag seconds after they change here.')
      await h.click(part(page, 'Push mirrors'))
      await h.pause(2500)
      await h.say('Webhooks: GitHub\'s format for CI servers, or Slack and Discord. Every delivery is kept, and can go again.')
      await h.click(part(page, 'Webhooks'))
      await h.pause(900)
      await h.click(page.getByRole('button', { name: 'Deliveries' }).nth(1))
      await h.pause(800)
      await h.click(page.locator('.v-expansion-panel-title').first())
      await h.pause(3000)
    })
    await scene(b, { name: 'chat', role: 'KOVA', setup: page => chatPage(page, chat) }, async (page, h) => {
      await h.say('What the team\'s Discord channel got from that webhook while all of this happened.', 800)
      for (let i = 0; i < chat.length; i++) {
        await page.evaluate(i => window.__chat(i), i)
        await h.pause(Math.min(650, 9000 / chat.length))
      }
      await h.pause(2200)
    })
  },

  async orgs(b) {
    chapter('14 · Organizations, teams and subgroups')
    await scene(b, { name: 'org', ...who('alice'), start: '/acme' }, async (page, h) => {
      await h.say('Acme Studio is an organization: its repositories, a board, its members, and secrets for all of its CI.', 2000)
      await h.click(tab(page, 'Members'))
      await h.pause(1800)
      await h.say('Teams give a group of people a role in all of Acme\'s repositories, or in the ones picked for them.')
      await h.click(tab(page, 'Teams'))
      await h.pause(1000)
      await h.click(page.getByRole('button', { name: 'New team' }))
      await h.type(h.field('Name', h.dialog()), 'Design', { delay: 80 })
      await h.choose('Role', 'Read', { scope: h.dialog(), exact: false })
      await h.click(h.box('People', h.dialog()))
      await page.keyboard.type('ha', { delay: 120 })
      await h.click(h.option('hana', false))
      await page.keyboard.press('Escape')
      await h.click(h.dialog().getByRole('button', { name: 'Save' }))
      await h.pause(2000)
      await h.say('Subgroups: organizations inside organizations, as on GitLab. Acme keeps its client sites in one.')
      await h.click(tab(page, 'Repositories'))
      await h.click(page.getByRole('link', { name: /Client sites/ }).first())
      await page.waitForURL(/\/acme\/clients$/)
      await h.hydrated()
      await h.pause(1500)
      await h.say('Acme\'s members keep their roles here, marked "via acme". Frank, a freelancer, is in this subgroup only.')
      await h.click(tab(page, 'Members'))
      await h.pause(2800)
    })
  },

  async newRepo(b) {
    chapter('15 · New repositories, templates, moving in')
    await scene(b, { name: 'new-repo', ...who('alice'), start: '/acme', setup: async (page, h) => {
      // acme's starter, a template since long ago.
      const { api } = await as('alice')
      if (!(await api.get('/api/repos/acme/nuxt-starter')).ok()) {
        await api.post('/api/repos', { data: { owner: 'acme', name: 'nuxt-starter', description: 'What every client site starts from', private: true, readme: true } })
        commitInto('acme/nuxt-starter', { files: { 'nuxt.config.ts': 'export default defineNuxtConfig({\n  modules: [\'@nuxtjs/tailwindcss\'],\n})\n', 'package.json': '{\n  "name": "nuxt-starter",\n  "scripts": { "dev": "nuxt dev" }\n}\n', 'pages/index.vue': '<template>\n  <main />\n</template>\n' }, message: 'The starter', who: 'alice' })
        await api.patch('/api/repos/acme/nuxt-starter', { data: { template: true } })
      }
      await h.go('/acme')
    } }, async (page, h) => {
      await h.say('A new repository, for the organization or herself, public or private.', 300)
      await h.click(page.getByRole('link', { name: 'New repository' }).first())
      await page.waitForURL(/\/new/)
      await h.hydrated()
      await h.type(h.field('Repository name'), 'landing-page', { delay: 60 })
      await h.type(h.field('Description (optional)'), 'The spring campaign\'s landing page', { delay: 25 })
      await h.click(page.getByRole('radio', { name: /^Private/ }))
      await h.say('It can start from a template: the same files, a history of its own.')
      await h.click(h.box('Start from a template (optional)'))
      await h.click(h.option('acme/nuxt-starter', false))
      await h.click(page.getByRole('button', { name: 'Create repository' }))
      await page.waitForURL(/\/acme\/landing-page/)
      await h.hydrated()
      await h.pause(2300)
      await h.say('Or import one from any git URL: once, or as a mirror that fetches every hour.')
      await h.go('/new')
      await h.click(page.getByRole('button', { name: 'Import from a URL' }))
      await h.pause(500)
      await h.type(h.field('Clone URL'), 'https://github.com/acme/old-website.git', { delay: 28 })
      await h.pause(1200)
      await h.say('Moving in? Migrate brings repositories over with their issues, pull requests, reviews, releases and wiki.')
      await h.go('/new/migrate')
      await h.pause(1200)
      await h.say('From GitHub, GitLab, Gitea or Forgejo, with a token that never leaves memory. Issues keep their numbers.')
      for (const name of ['GitLab', 'Gitea or Forgejo'])
        await h.click(page.getByRole('button', { name, exact: true }), { pause: 1300 })
      await h.pause(1000)
    })
  },

  async wiki(b) {
    chapter('16 · Wiki and snippets')
    await scene(b, { name: 'wiki', ...who('alice'), start: `/${SITE}/wiki` }, async (page, h) => {
      await h.say('The wiki: pages in folders, a search across them, files kept in the wiki\'s own git repository.', 1800)
      await h.click(page.getByRole('link', { name: 'Deploy', exact: true }))
      await page.waitForURL(/\/wiki\/Guides\/Deploy/)
      await h.hydrated()
      await h.pause(1300)
      await h.type(page.getByRole('textbox', { name: 'Search the wiki' }), 'safari', { delay: 110 })
      await page.waitForURL(/q=safari/)
      await h.pause(1800)
      await h.click(page.getByRole('link', { name: /Browser support/ }).first())
      await page.waitForURL(/\/wiki\/Guides\/Browser-support/)
      await h.hydrated()
      await h.say('Drop any file while editing: it\'s committed into the wiki and linked from the page.')
      await h.click(page.getByRole('button', { name: 'Edit', exact: true }))
      await h.pause(800)
      await h.click(page.locator('main textarea').first(), { pause: 100 })
      await page.keyboard.press('Control+End')
      await page.keyboard.type('\n\nThe test matrix: ', { delay: 30 })
      await page.locator('input[type=file]').first().setInputFiles({ name: 'browser-matrix.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4 demo') })
      await h.pause(1800)
      await h.click(page.getByRole('button', { name: 'Save page' }))
      await h.pause(2000)
    })
    await scene(b, { name: 'snippets', ...who('alice'), start: '/snippets/new' }, async (page, h) => {
      await h.say('Snippets: a few files that don\'t need a repository, with their own history, cloned like one.', 600)
      await h.type(h.field('Title'), 'Backup the Kova volume', { delay: 40 })
      await h.type(page.getByRole('textbox', { name: 'File name' }), 'backup.sh', { delay: 60, clear: true })
      await h.pause(400)
      await h.click(page.locator('[data-line]').first(), { pause: 100 })
      await page.keyboard.type('#!/bin/sh\nset -e\ndocker compose exec kova sqlite3 /data/app.db ".backup /data/app.db.bak"\ntar czf "kova-$(date +%F).tgz" -C /srv kova-data', { delay: 16 })
      await h.pause(600)
      await h.click(page.getByRole('button', { name: 'Create snippet' }))
      await page.waitForURL(/\/snippets\/\d+$/)
      await h.hydrated()
      await h.pause(2200)
    })
  },

  async settings(b) {
    chapter('17 · Your profile, themes, keys, MCP')
    await scene(b, { name: 'settings', ...who('alice'), start: '/settings' }, async (page, h) => {
      await h.say('Settings: her picture, cropped square in the browser, her name, time zone and date formats.', 300)
      const [chooser] = await Promise.all([page.waitForEvent('filechooser'), h.click(page.getByRole('button', { name: 'Upload picture' }))])
      await chooser.setFiles(`${STATE}alice.png`)
      await h.pause(1600)
      await h.click(h.dialog().getByRole('button', { name: /^(Save|Use|Crop|Upload)/ }).last())
      await h.pause(1300)
      await h.say('Eleven themes, each with a light and a dark side. Hers only; everyone else keeps the site\'s.')
      await h.show(page.getByRole('radio', { name: 'Catppuccin', exact: true }))
      for (const name of ['Catppuccin', 'Nord', 'Tokyo Night', 'Rosé Pine', 'Dracula'])
        await h.click(page.getByRole('radio', { name, exact: true }), { pause: 1000 })
      await h.say('Light, dark or as the device, from the account menu.')
      await h.click(page.getByRole('button', { name: /^Account menu/ }))
      await h.click(page.getByRole('button', { name: 'Dark', exact: true }))
      await page.keyboard.press('Escape')
      await h.pause(1000)
      for (const name of ['Tokyo Night', 'Gruvbox', 'Midnight'])
        await h.click(page.getByRole('radio', { name, exact: true }), { pause: 1000 })
      await h.click(page.getByRole('button', { name: /^Account menu/ }))
      await h.click(page.getByRole('button', { name: 'Light', exact: true }))
      await page.keyboard.press('Escape')
      await h.click(page.getByRole('radio', { name: 'The site\'s (Kova)' }), { pause: 700 })
      await h.say('Security: where she\'s signed in, passkeys, two-factor sign-in with any authenticator app.')
      await h.click(part(page, 'Security'))
      await h.pause(1800)
      await h.scroll(300, 1800)
      await h.top()
      await h.say('Access tokens for git over HTTP and API clients, shown once, kept only as a hash.')
      await h.click(part(page, 'Tokens'))
      await h.type(page.getByRole('textbox', { name: /^Token name/ }), 'laptop', { delay: 70 })
      await h.click(page.getByRole('button', { name: 'Create token' }))
      await h.pause(1300)
      await h.say('With one, an AI assistant works on issues, code and reviews through Kova\'s MCP server, as her: this line adds it to Claude Code.')
      await h.show(page.getByText(/^claude mcp add/))
      await h.pause(2500)
      await h.say('SSH keys: Kova serves git over SSH itself. The same key signs commits, and Kova marks them verified.')
      await h.click(part(page, 'SSH keys'))
      await h.pause(2200)
    })
    await scene(b, { name: 'profile', ...who('alice'), start: '/alice' }, async (page, h) => {
      await h.say('Her profile: a year of contributions, and the repositories she pins to the top.', 1800)
      await h.click(page.getByRole('button', { name: 'Pin repositories' }))
      await h.pause(500)
      await h.click(h.box('Repositories', h.dialog()))
      for (const r of ['acme/kova', 'acme/website', 'alice/dotfiles'])
        await h.click(h.option(r, false), { pause: 150 })
      await page.keyboard.press('Escape')
      await h.click(h.dialog().getByRole('button', { name: 'Save' }))
      await h.pause(2200)
    })
  },

  async admin(b) {
    chapter('18 · Site administration')
    await scene(b, { name: 'admin', ...who('mira'), start: '/admin' }, async (page, h) => {
      await h.say('Mira runs the server. Branding: the site\'s name, logo and theme, for everyone, previewed as she picks.', 1200)
      for (const name of ['Forest', 'Catppuccin', 'Solarized', 'Kova'])
        await h.click(page.getByRole('radio', { name, exact: true }), { pause: 1100 })
      await h.say('Who may sign up, who must have two-factor sign-in, and a line for everyone at the top of every page.')
      await h.click(part(page, 'General'))
      await h.pause(1500)
      await h.type(h.field('Text'), 'Down for an upgrade on **Saturday at 8:00**, ten minutes at most.', { delay: 28 })
      await h.click(page.getByRole('button', { name: 'Announce', exact: true }))
      await h.pause(2300)
      await h.click(page.getByRole('button', { name: 'Take it down' }))
      await h.pause(500)
      await h.say('Users: admins, invites by email, and accounts turned off when someone leaves. Their work and tracked time stay.')
      await h.click(part(page, 'Users'))
      await h.pause(1800)
      await h.click(page.getByRole('button', { name: 'ivan: more' }))
      await h.pause(1600)
      await page.keyboard.press('Escape')
      await h.say('Storage: every repository by size. git maintenance runs by itself, or with a click.')
      await h.click(part(page, 'Repositories'))
      await h.pause(1300)
      await h.click(page.getByRole('button', { name: 'Optimize' }).first())
      await h.pause(2000)
      await h.say('Runners for CI: a docker run line starts one on any machine. Preferred, normal or fallback, as each should be used.')
      await h.click(part(page, 'Runners'))
      await h.pause(3000)
      await h.say('And an audit log: who signed in, and who changed what.')
      await h.click(part(page, 'Audit log'))
      await h.pause(2500)
    })
  },

  async phone(b) {
    chapter('19 · On a phone')
    await scene(b, { name: 'phone', ...who('alice'), setup: page => phonePage(page) }, async (page, h) => {
      const left = page.frameLocator('#left')
      const right = page.frameLocator('#right')
      const columns = right.locator('main .overflow-x-auto:has(section)').first()
      await h.say('On a phone: a bottom bar, compact pages, the board a column at a time. It installs as an app.', 1500)
      await columns.evaluate(e => e.scrollBy({ left: 330, behavior: 'smooth' }))
      await h.pause(1500)
      await columns.evaluate(e => e.scrollBy({ left: 330, behavior: 'smooth' }))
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
      subtitle: '1 · Code, history, search and blame on plain git repositories, with LFS\n2 · Pull requests that merge when they\'re ready; CI on your own runners\n3 · Issues, kanban boards and time tracking with reports\n4 · Subgroups, teams, wikis, snippets; migrations from GitHub, GitLab, Gitea and Forgejo\n5 · One Node process, one SQLite file, one container to run; an API and an MCP server for assistants',
      ms: 9000,
    })
  },
}

const names = Object.keys(scenes)
const from = names.indexOf(process.env.FROM ?? names[0])
const to = names.indexOf(process.env.TO ?? names.at(-1))
if (from === -1 || to === -1)
  throw new Error(`scenes: ${names.join(', ')}`)
const browser = await launch()
try {
  await prepare(browser)
  for (const name of names.slice(from, to + 1)) {
    console.log(name)
    // What this scene starts from, to record it again alone: env.sh load tour-<scene>, then FROM=<scene>.
    if (process.env.CKPT)
      spawnSync('bash', [new URL('env.sh', import.meta.url).pathname, 'save', `tour-${name}`], { stdio: 'inherit' })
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
