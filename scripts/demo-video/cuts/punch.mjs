// Punch: the loud one, flat, cut hard to the track. Words slam in on the beats; the build is the everyday, a verb at a
// time (plan, code, review, ship), each a take with the camera on the cursor, each shot shorter than the one before
// into the drop; the drop is a feature every two beats; the fill strobes through the themes; the silence breathes;
// the second drop lights a desktop, a tablet and a phone, then recaps a beat a shot.
//   q0–8    a word a beat: your team's code deserves a better home
//   q8–36   PLAN a card to Done · CODE Ctrl+K to a file · REVIEW a line commented · SHIP merged
//   q36–44  black, MEET; the mark slams in on the drop, its name
//   q44–68  a feature every two beats, its name on a tag
//   q68–72  the board through eight themes, half a beat each
//   q72–88  the silence: what's new, a bar each; one process, one file
//   q88–92  one command to run it
//   q92–100 the three devices slam on
//   q100–108 a beat a shot: what each take did
//   q108–120 a grid of windows, one a beat
//   q120–   the mark, the end card
import { MARK, parts } from './parts.mjs'

export default function punch(api) {
  const { T, END, BEAT, moment, follow, shot, label, type, wordmark, words, esc, id, on, fx, html, js, css } = api
  const { win, view, layer, place, trio, drawnMark } = parts(api)
  js.push(`const shake = (at, px) => [1, -0.8, 0.6, -0.4, 0.2, 0].forEach((k, i) => tl.set('#stage', { x: k * px, y: -k * px * 0.6 }, at + i / 30))`)
  const flash = (q, from = 0.6, d = 0.3) => js.push(`flash(${from}, ${d}, ${T(q)})`)
  const shake = (q, px = 12) => js.push(`shake(${T(q)}, ${px})`)

  /** One big word (or a few) from beat a to b, slammed in: large to its size in a blink. */
  function slam(a, b, text, cls = '') {
    const sid = id('w')
    // As large as fits 1700 px: Inter Black's capitals run about 0.7 em.
    const size = Math.min(230, Math.floor(1700 / (text.replace(/<[^>]+>/g, '').length * 0.7)))
    html.push(`<div id="${sid}" class="slam ${cls}" style="font-size:${size}px"><span>${text}</span></div>`)
    on(`#${sid}`, T(a), T(b))
    js.push(`tl.fromTo('#${sid} span', { scale: 1.35, opacity: 0 }, { scale: 1, opacity: 1, duration: 0.16, ease: 'expo.out' }, ${T(a)})`)
    return sid
  }
  /** A feature's name on a black tag with an orange shadow, top left, from beat a to b. */
  function tag(a, b, text) {
    const tid = id('g')
    html.push(`<div id="${tid}" class="tag"><span>${esc(text)}</span></div>`)
    on(`#${tid}`, T(a), T(b))
    js.push(`tl.fromTo('#${tid} span', { x: -60, opacity: 0 }, { x: 0, opacity: 1, duration: 0.2, ease: 'expo.out' }, ${T(a)})`)
  }
  /** A take full frame, landing with a punch: a touch large, settling in a fifth of a second. */
  function hit(a, b, opts) {
    const sid = follow(a, b, opts)
    js.push(`tl.fromTo('#${sid}', { scale: 1.08 }, { scale: 1, duration: 0.22, ease: 'expo.out' }, ${T(a)})`)
    return sid
  }
  /** Where a tour clip's moment is, as seconds into its file (follow's `after`). */
  const at = (clip, cap, after = 0) => +moment(clip, cap, after).t.toFixed(3)

  // q0–8, the thin opening: a word a beat on black.
  for (const [a, b, word] of [[0, 1, 'Your'], [1, 2, 'team\'s'], [2, 4, 'code'], [4, 5, 'deserves'], [5, 6, 'a better'], [6, 8, '<b>home.</b>']])
    slam(a, b, word)

  // q8–36, the build: the everyday, a verb at a time, each shot shorter than the last.
  const BUILD = [
    [8, 16, 'Plan', { take: 'board-done', after: 0.35, rate: 1 }],
    [16, 24, 'Code', { take: 'palette', after: 0.3, rate: 1.1 }],
    [24, 30, 'Review', { take: 'comment', after: 0.9, rate: 1.5 }],
    [30, 35, 'Ship', { take: 'merge', after: 0.45, rate: 1.15 }],
  ]
  BUILD.forEach(([a, b, verb, take]) => {
    hit(a, b, { ...take, sound: 0.3 })
    tag(a, b, `${verb}.`)
    flash(a, 0.45, 0.25)
    fx('whoosh', T(a) - 0.05, 0.25)
  })
  // Two half beats of themes into the stop.
  ;[0, 1].forEach(i => follow(35 + i / 2, 35.5 + i / 2, { take: 'board-themes', after: 0.7 * (3 + 2 * i) + 0.1, focus: [720, 375], zoom: [1, 1] }))

  // q36–44: the bass out, black; MEET; on the drop the mark slams in, the screen shakes, its name under it.
  slam(38, 40, 'Meet')
  const mark = layer(40, 44, `<div class="mark">${MARK}</div>`)
  js.push(`tl.fromTo('#${mark} .mark', { scale: 2.6, opacity: 0 }, { scale: 1, opacity: 1, duration: 0.45, ease: 'expo.out' }, ${T(40)})`)
  wordmark(40, 44, 'self-hosted git forge')
  flash(40, 0.9, 0.5)
  shake(40, 16)
  fx('riser', T(40) - 3.5, 0.3, 6.53)
  fx('impact-bass-1', T(40), 0.8)

  // q44–68, the drop: a feature every two beats, on a tag; a flash on every bar.
  const DROP = [
    ['Kanban boards', { take: 'board-done', after: 1.2, rate: 1.5 }],
    ['Ctrl+K', { take: 'palette', after: 0.8, rate: 1.6 }],
    ['Code search', { take: 'search', after: 1.8, rate: 1.3 }],
    ['Blame', { take: 'blame', after: 0.55, rate: 1.2 }],
    ['Line comments', { take: 'comment', after: 3.5, rate: 1.2 }],
    ['Merge', { take: 'merge', after: 0.5, rate: 1.2 }],
    ['Time tracking', { take: 'timer', after: 0.5, rate: 1.4 }],
    ['Wiki', { take: 'wiki', after: at('wiki', 'The wiki', 1), rate: 1.4, zoom: [1, 1.3] }],
    ['Issues', { take: 'issues', after: at('issues', 'Issues: labels', 0.5), rate: 1.4, zoom: [1, 1.3] }],
    ['Releases', { take: 'refs', after: at('refs', 'Releases', 0.6), rate: 1.4, zoom: [1, 1.3] }],
    ['Subgroups', { take: 'subgroups', after: at('subgroups', 'Acme\'s members', 0.3), rate: 1.4, zoom: [1, 1.3] }],
    ['Your branding', { take: 'admin', after: at('admin', 'A theme from one colour', 0.5), rate: 1.4, zoom: [1, 1.3] }],
  ]
  DROP.forEach(([name, take], i) => {
    const a = 44 + 2 * i
    hit(a, a + 2, { ...take, sound: 0.22 })
    tag(a, a + 2, name)
    if (i % 2 === 0)
      flash(a, 0.3, 0.2)
  })

  // q68–72, the fill: the board through eight themes, half a beat each.
  for (let i = 0; i < 8; i++)
    follow(68 + i / 2, 68.5 + i / 2, { take: 'board-themes', after: 0.7 * (i + 1) + 0.15, focus: [720, 375], zoom: [1.05, 1.05] })
  tag(68, 72, 'Eleven themes')
  fx('glitch-3', T(68), 0.2)

  // q72–88, the silence: what's new, a bar each, slow; then the two lines, a slam each.
  // Each from where its clip shows the thing: subgroups nesting, the confidential box ticked, a snippet typed and made.
  const NEW = [['subgroups', 'They nest', 0.3, 1, 'Subgroups', 'organizations within organizations'], ['confidential', '', 3.6, 1.2, 'Confidential issues', 'on public repositories'], ['snippets', '', 8.6, 1.5, 'Snippets', 'gists, with history']]
  NEW.forEach(([clip, cap, after, rate, name, sub], i) => {
    const a = 72 + 4 * i
    shot(a, a + 4, { clip, cap, after, rate, from: [720, 375, 1], to: [720, 375, 1.08] })
    label(a, a + 4, name, sub)
  })
  tag(72, 76, 'New in Kova')
  slam(84, 86, 'One Node process.')
  slam(86, 88, 'One SQLite file.')

  // q88–92, the rebuild: one command to run it.
  hit(88, 92, { take: 'docker', after: 0.2, rate: 1, zoom: [1.1, 1.9] })
  tag(88, 92, 'One command.')

  // q92–100, the second drop: a desktop, a tablet and a phone slam on, the same board on each.
  const devs = layer(92, 100, trio(92, 100, 'devices-board', { base: 900, size: 1.05 }))
  js.push(`tl.fromTo('#${devs}', { scale: 1.15 }, { scale: 1, duration: 0.4, ease: 'expo.out' }, ${T(92)})`)
  type(92, 100, [[92, `${words('On every')} <span class="w accent">screen.</span>`]], 'head')
  flash(92, 0.85, 0.45)
  shake(92, 12)
  fx('impact-bass-1', T(92), 0.6)

  // q100–108: a beat a shot, what each take did.
  const RECAP = [['board-done', 2.2], ['palette', 2.4], ['search', 2.6], ['comment', 3.9], ['merge', 2.6], ['timer', 1.4], ['blame', 2.2], ['docker', 2.0]]
  RECAP.forEach(([take, after], i) => {
    hit(100 + i, 101 + i, { take, after, rate: 1, sound: 0 })
    flash(100 + i, 0.25, 0.15)
  })

  // q108–120: a grid of windows, one a beat, then the whole of it settling back.
  const GRID = [['code', 'Highlighted code', 1], ['board', 'Drag a card', 1], ['review', 'Files changed', 2], ['issues', 'Milestones', 0.5], ['pull', 'Its checks', 1], ['settings', 'Eleven themes', 3], ['wiki', 'The wiki', 2], ['time-report', 'This week', 1.5], ['commits', 'A commit', 1], ['org-board', 'The organization', 1], ['admin', 'A theme from one colour', 1.5], ['subgroups', 'They nest', 1]]
  const [GW, GH] = [420, Math.round(420 / 1.92)]
  const grid = layer(108, 120, GRID.map(([clip, cap, after], i) => place(60 + (i % 4) * (GW + 40), 120 + Math.floor(i / 4) * (GH + 34 + 40), win(view(108, 120, { w: GW, h: GH, clip, cap, after, rate: 1, to: [720, 375, 1] }), { url: 'git.acme.studio', cls: 'small' }))).join(''))
  GRID.forEach((_, i) => js.push(`tl.fromTo('#${grid} .at:nth-child(${i + 1})', { scale: 0.6, opacity: 0 }, { scale: 1, opacity: 1, duration: 0.3, ease: 'back.out(1.8)' }, ${T(108 + i)})`))
  js.push(`tl.fromTo('#${grid}', { scale: 1 }, { scale: 0.92, duration: ${T(12).toFixed(3)}, ease: 'power1.in' }, ${T(108)})`)

  // q120–end: the mark draws itself on the last fill; the end card.
  drawnMark(120, END / BEAT, 121, 'end')
  wordmark(124, END / BEAT, 'A lightweight self-hosted git forge, with a UI people enjoy using.', { chips: ['One container', 'One SQLite file', 'AGPL-3.0'], cls: 'end' })
  flash(124, 0.5, 0.4)
  fx('impact-bass-2', T(124) - 0.12, 0.6)

  css.push(`
.slam { position: absolute; inset: 0; z-index: 5; display: flex; align-items: center; justify-content: center; padding: 0 110px; text-align: center; visibility: hidden; opacity: 0; }
.slam span { display: inline-block; font-weight: 900; letter-spacing: -.05em; line-height: .95; text-transform: uppercase; }
.slam b { color: var(--spark); font-weight: 900; }
.tag { position: absolute; left: 80px; top: 70px; z-index: 6; visibility: hidden; opacity: 0; }
.tag span { display: inline-block; padding: 14px 28px 18px; background: #000; color: #fff; font-size: 84px; font-weight: 900; letter-spacing: -.035em; line-height: 1; text-transform: uppercase; box-shadow: 10px 10px 0 var(--spark); }
.label { padding: 30px 46px 36px; border-radius: 24px; background: rgba(4,6,12,.88); box-shadow: 0 24px 70px rgba(0,0,0,.4); }
.label .t { font-size: 80px; }
.label .bar { width: 56px; height: 7px; margin-bottom: 22px; }
.label .sub { color: #c8d3e6; font-size: 32px; }
.type.head .line { font-size: 96px; }
.layer { z-index: 3; }
`)
}
