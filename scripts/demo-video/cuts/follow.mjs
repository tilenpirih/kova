// Follow: as Screen Studio presents an app. One window on a soft gradient, the take inside it, the camera on the cursor
// (in close for each click, back out for what it did), a line under the window saying what the click does. A take a
// bar or two, cut on the bars; no flashes. The gradient changes with the music: night blue in the build, warm in the
// silence.
//   q0–8    the line, on the gradient
//   q8–36   a card to Done · Ctrl+K to a file · a line commented · a pull request merged, two bars to one and a half
//   q36–44  the mark draws itself; its name
//   q44–72  a feature a bar, said under the window
//   q72–88  warm: what's new; one process, one file
//   q88–92  one command to run it
//   q92–108 a desktop, a tablet and a phone
//   q108–120 rows of windows drifting
//   q120–   the mark, the end card
import { parts } from './parts.mjs'

export default function followCut(api) {
  const { T, END, BEAT, moment, follow, type, wordmark, words, id, on, fx, html, js, css } = api
  const { HOST, view, win, layer, place, rise, trio, drawnMark } = parts(api)
  const [W, H] = [1600, Math.round(1600 / 1.92)]
  const at = (clip, cap, after = 0) => +moment(clip, cap, after).t.toFixed(3)

  // The gradients, one over another, each faded in for its part of the music.
  const GROUNDS = [
    [0, 72, 'night'],
    [72, 88, 'warm'],
    [88, 200, 'vivid'],
  ]
  html.unshift(GROUNDS.map(([a, , g]) => `<div class="ground ${g}" id="ground-${a}"></div>`).join(''))
  GROUNDS.forEach(([a]) => js.push(`tl.fromTo('#ground-${a}', { opacity: 0 }, { opacity: 1, duration: ${a ? 0.6 : 1.2}, ease: 'power1.inOut' }, ${T(a)})`))

  /** What a shot shows, said under the window. */
  function say(a, b, text) {
    const cid = id('c')
    html.push(`<div id="${cid}" class="say"><span>${words(text)}</span></div>`)
    on(`#${cid}`, T(a), T(b))
    js.push(`words('#${cid} .w', ${T(a) + 0.1})`)
  }
  /** A take in the window from beat a to b, the camera on its cursor; `bare` for a terminal (no browser bar). */
  function take(a, b, opts, text, { url = 'acme/website', bare = false, enter = false } = {}) {
    const lid = layer(a, b, place((1920 - W) / 2, 50, win(follow(a, b, { w: W, h: H, inline: true, ...opts }), bare ? { bare } : { url: `${HOST}/${url}` })))
    if (enter)
      rise(`#${lid} .at`, a, { y: 140, d: 0.9 })
    say(a, b, text)
  }

  // q0–8: the line, on the gradient.
  type(0, 8, [[1, words('Your team\'s code')], [3, `${words('deserves a better')} <span class="w accent">home.</span>`]], 'mid clean')

  // q8–36: four takes, each one thing done, from two bars down to one and a half.
  take(8, 16, { take: 'board-done', after: 0.35, rate: 1 }, 'Drag a card to Done, and its issue closes.', { url: 'acme/website/board', enter: true })
  take(16, 24, { take: 'palette', after: 0.3, rate: 1.1 }, 'Ctrl+K, a few letters, and the file is open.', { url: 'acme/kova' })
  take(24, 30, { take: 'comment', after: 0.9, rate: 1.5 }, 'Comment on any line of a pull request.', { url: 'acme/website/pull/26' })
  take(30, 36, { take: 'merge', after: 0.4, rate: 1 }, 'Approved? Merge it, right there.', { url: 'acme/website/pull/26' })

  // q36–44: the mark draws itself on the drop; its name.
  drawnMark(36, 44, 40)
  type(37.5, 40, [[38, `<span class="w">Meet</span>`]], 'under clean')
  wordmark(40, 44, 'self-hosted git forge')
  fx('impact-bass-1', T(40), 0.6)
  fx('sparkle', T(40) + 0.45, 0.25)

  // q44–72: a feature a bar.
  const FEATURES = [
    [{ take: 'search', after: 0.8, rate: 1.1 }, 'Search the code: every match, highlighted.', 'acme/kova/search'],
    [{ take: 'blame', after: 0.3 }, 'Blame: who changed each line.', 'acme/kova'],
    [{ take: 'timer', after: 0.4 }, 'Timers run in the header.', 'acme/website/issues/4'],
    [{ take: 'themes', after: 0.2, rate: 2 }, 'Eleven themes, each light and dark.', 'settings'],
    [{ take: 'review', after: 17.2, rate: 1.2, zoom: [1, 1.4] }, 'Suggestions apply in one click.', 'acme/website/pull/23'],
    [{ take: 'new-issue', after: at('new-issue', 'Markdown with a toolbar', 0.5), rate: 1.3, zoom: [1, 1.4] }, 'Issues in markdown, with a toolbar.', 'acme/website/issues/new'],
    [{ take: 'board-themes', after: 4.3, focus: [720, 375], zoom: [1, 1] }, 'The board, in every theme.', 'acme/website/board'],
  ]
  FEATURES.forEach(([opts, text, url], i) => take(44 + 4 * i, 48 + 4 * i, opts, text, { url }))

  // q72–88: warm; what's new, a bar each; then the line about running it.
  // Each from where its clip shows the thing: subgroups nesting, the confidential box ticked, a snippet typed and made.
  const NEW = [
    [{ take: 'subgroups', after: at('subgroups', 'They nest', 0.3), rate: 1.1 }, 'New: subgroups, organizations within organizations.', 'acme/clients'],
    [{ take: 'confidential', after: 3.6, rate: 1.2 }, 'New: confidential issues, on public repositories.', 'acme/website/issues/new'],
    [{ take: 'snippets', after: 8.6, rate: 1.5 }, 'New: snippets, with history.', 'snippets/new'],
  ]
  NEW.forEach(([opts, text, url], i) => take(72 + 4 * i, 76 + 4 * i, { zoom: [1, 1.3], ...opts }, text, { url }))
  type(84, 88, [[84, words('One Node process.')], [85.5, words('One SQLite file.')]], 'mid clean')

  // q88–92: one command to run it.
  take(88, 92, { take: 'docker', after: 0.2, zoom: [1.1, 1.8] }, 'One command to run it.', { bare: true })

  // q92–108: a desktop, a tablet and a phone, the same page on each.
  layer(92, 100, trio(92, 100, 'devices-board', { base: 880 }))
  layer(100, 108, trio(100, 108, 'devices-issues', { base: 880 }))
  say(92, 108, 'The same Kova on a desktop, a tablet and a phone.')
  fx('impact-bass-1', T(92), 0.45)

  // q108–120: rows of windows drifting past.
  const ROWS = [
    [['code', 'Highlighted code', 1], ['board', 'Drag a card', 1], ['issues', 'Milestones', 0.5], ['wiki', 'The wiki', 2], ['commits', 'A commit', 1]],
    [['review', 'Files changed', 2], ['time-report', 'This week', 1.5], ['settings', 'Eleven themes', 3], ['org-board', 'The organization', 1], ['admin', 'A theme from one colour', 1.5]],
    [['pull', 'Pull requests:', 0.5], ['subgroups', 'They nest', 1], ['edit', 'Small changes', 2], ['refs', 'Releases', 1], ['new-issue', 'Markdown with a toolbar', 1.5]],
  ]
  const RW = 560
  const RH = Math.round(RW / 1.92)
  const rows = ROWS.map((row, r) => `<div class="row" style="top:${60 + r * (RH + 44 + 34)}px">${row.map(([clip, cap, after]) => win(view(108, 120, { w: RW, h: RH, clip, cap, after, rate: 1, to: [720, 375, 1] }), { url: HOST, cls: 'small' })).join('')}</div>`).join('')
  const drift = layer(108, 120, rows)
  ROWS.forEach((_, r) => js.push(`tl.fromTo('#${drift} .row:nth-child(${r + 1})', { x: ${r % 2 ? -900 : -100} }, { x: ${r % 2 ? -100 : -900}, duration: ${T(12).toFixed(3)}, ease: 'none' }, ${T(108)})`))
  js.push(`tl.fromTo('#${drift}', { opacity: 0 }, { opacity: 1, duration: 0.4 }, ${T(108)})`)

  // q120–end: the mark, the end card.
  drawnMark(120, END / BEAT, 121, 'end')
  wordmark(124, END / BEAT, 'A lightweight self-hosted git forge, with a UI people enjoy using.', { chips: ['One container', 'One SQLite file', 'AGPL-3.0'], cls: 'end' })
  fx('impact-bass-2', T(124) - 0.12, 0.5)

  css.push(`
.ground { position: absolute; inset: 0; z-index: 0; opacity: 0; }
.ground.night { background: radial-gradient(1100px 800px at 15% 10%, #5b7cff 0%, transparent 60%), radial-gradient(1000px 700px at 90% 95%, #b04bd6 0%, transparent 55%), #16205a; }
.ground.warm { background: radial-gradient(1100px 800px at 20% 15%, #ffb38a 0%, transparent 60%), radial-gradient(1000px 700px at 85% 90%, #ff7aa8 0%, transparent 55%), #7a3b6b; }
.ground.vivid { background: radial-gradient(1100px 800px at 15% 15%, #3d7bff 0%, transparent 60%), radial-gradient(1000px 700px at 88% 90%, #ff8a3d 0%, transparent 55%), #1b1f5e; }
.say { position: absolute; left: 0; right: 0; bottom: 46px; z-index: 6; text-align: center; visibility: hidden; opacity: 0; }
.say span { font-size: 44px; font-weight: 700; letter-spacing: -.01em; color: #fff; text-shadow: 0 2px 18px rgba(0,0,0,.45); }
.win { box-shadow: 0 50px 120px -30px rgba(0,0,0,.6), 0 0 0 1px rgba(255,255,255,.18); }
.type.clean .box::before { display: none; }
.type.clean .line { text-shadow: 0 4px 30px rgba(0,0,0,.35); }
`)
}
