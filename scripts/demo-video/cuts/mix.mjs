// Mix: flat's look with punch's beat. Kova in browser windows on a dark ground, flat to the camera; the build is
// punch's four verbs (plan, code, review, ship), a take each in a wide window with the camera on the cursor (the only
// place it follows it); the drop is flat's, a feature a bar beside its window with a detail pulled out; the fill cuts
// the board through eight themes, half a beat each, as punch's did. Whole lines, never a word at a time; one flash on
// each drop, no shake.
//   q0–8    the line, alone
//   q8–36   Plan. a card to Done · Code. Ctrl+K to a file · Review. a line commented · Ship. merged; the first window
//           rises, its address typed
//   q36–44  the mark draws itself; on the drop, its name
//   q44–68  a feature a bar: its window on one side, its name on the other, a detail of it enlarged
//   q68–72  the fill: the board through eight themes, full frame
//   q72–88  light: what's new, a window each; one process, one file
//   q88–108 dark again: three device frames, lit on the drop
//   q108–120 rows of windows drifting
//   q120–   the mark, the end card
import { MARK, parts } from './parts.mjs'

export default function mix(api) {
  const { T, END, BEAT, follow, type, wordmark, words, esc, html, js, fx, css, readAt } = api
  const { HOST, view, win, layer, place, rise, trio, drawnMark } = parts(api)
  const flash = (q, from, d) => js.push(`flash(${from}, ${d}, ${T(q)})`)

  // The ground for the whole film: ink, a blue glow drifting slowly across it, a fine grid of dots.
  html.unshift(`<div id="ground"><div class="glow"></div><div class="dots"></div></div>`)
  js.push(`tl.fromTo('#ground .glow', { x: -260, y: -120, opacity: 0 }, { x: 260, y: 80, opacity: 1, duration: ${END.toFixed(3)}, ease: 'none' }, 0)`)

  // q0–8: the line, alone.
  type(0, 8, [[1, words('Your team\'s code')], [3, `${words('deserves a better')} <span class="w accent">home.</span>`]], 'mid')

  // q8–36: the everyday, a verb at a time, from two bars down to one and a half: each a take in a wide window, the
  // camera on the cursor (in close for the click, back out for what it did). The first window rises, its address typed.
  const W1 = 1600
  const H1 = Math.round(W1 / 1.92)
  const BUILD = [
    [8, 16, 'Plan.', 'Drag a card to Done.', { take: 'board-done', after: 0.35, rate: 1 }, 'acme/website/board'],
    [16, 24, 'Code.', 'Ctrl+K to any file.', { take: 'palette', after: 0.3, rate: 1.1 }, 'acme/kova'],
    [24, 30, 'Review.', 'Comment on any line.', { take: 'comment', after: 0.9, rate: 1.5 }, 'acme/website/pull/26'],
    [30, 36, 'Ship.', 'Approved, merged.', { take: 'merge', after: 0.4, rate: 1 }, 'acme/website/pull/26'],
  ]
  BUILD.forEach(([a, b, verb, line, opts, path], i) => {
    const lid = layer(a, b, place((1920 - W1) / 2, 180, win(follow(a, b, { ...opts, w: W1, h: H1, inline: true }), { url: `${HOST}/${path}` })))
    type(a, b, [[a + 0.1, `<span class="w accent">${esc(verb)}</span> ${words(line)}`]], 'head')
    if (i === 0) {
      rise(`#${lid} .at`, a, { y: 120, d: 0.8 })
      js.push(`tl.fromTo('#${lid} .url b', { clipPath: 'inset(0 100% 0 0)' }, { clipPath: 'inset(0 0% 0 0)', duration: 0.7, ease: 'steps(15)' }, ${T(a + 1)})`)
    }
  })
  fx('whoosh-cinematic', T(8), 0.2)

  // q36–44: the mark: its tile grows in, the K draws itself on the drop with a flash, the dot lands; its name.
  drawnMark(36, 44, 40)
  type(37.5, 40, [[38, `<span class="w">Meet</span>`]], 'under')
  wordmark(40, 44, 'self-hosted git forge')
  flash(40, 0.5, 0.45)
  fx('impact-bass-1', T(40), 0.7)
  fx('sparkle', T(40) + 0.45, 0.25)

  // q44–68: a feature a bar. Its window on one side, its name on the other; half a beat in, a detail of the same
  // picture, enlarged, in a smaller window over the corner of the big one.
  const FEATURES = [
    ['Browse code', 'code', 'Highlighted code', 1, [720, 375, 1], [560, 420], 'acme/kova'],
    ['Code review', 'review', 'Files changed', 1, [720, 375, 1], [560, 500], 'acme/website/pull/23'],
    ['Suggested changes', 'review', 'The suggestion shows', 0.4, [720, 520, 1.12], [580, 665], 'acme/website/pull/23'],
    ['Pull requests', 'pull', 'Its checks', 1, [720, 450, 1.08], [255, 570], 'acme/website/pull/23'],
    ['Time tracking', 'time', 'Bob, a developer', 0.8, [720, 375, 1], [1160, 610], 'acme/website/issues/4'],
    ['Plain git', 'terminal', '…and commits', 0.3, [720, 375, 1], [440, 600], null],
  ]
  const FW = 1060
  const FH = Math.round(FW / 1.92)
  const top = (1080 - FH - 44) / 2
  FEATURES.forEach(([name, clip, cap, after, from, detail, path], i) => {
    const a = 44 + 4 * i
    const left = i % 2 === 0 // the window on the right, the name on the left
    const wx = left ? 760 : 100
    const big = place(wx, top, win(view(a, a + 4, { w: FW, h: FH, clip, cap, after, from }), path ? { url: `${HOST}/${path}` } : { bare: true }), 'z-index:1')
    // The detail over the window's inner bottom corner, a little past its edge, at 1.6× the page (the window shows it
    // at 0.74×): zoom 4 in a box whose page-covering scale is 0.4.
    const zoom = place(left ? wx - 130 : wx + FW - 390, top + FH - 170, `<div class="lens">${view(a + 0.5, a + 4, { w: 520, h: 300, clip, cap, after: after + T(0.5) * 1.2, from: [...detail, 4], to: [...detail, 4.25] })}</div>`, 'z-index:2')
    const text = `<div class="feat ${left ? '' : 'right'}"><div class="num">${String(i + 1).padStart(2, '0')}</div><div class="name">${words(name)}</div></div>`
    const lid = layer(a, a + 4, big + zoom + text)
    rise(`#${lid} .at:nth-child(1)`, a, { x: left ? 70 : -70, y: 0 })
    rise(`#${lid} .at:nth-child(2)`, a + 0.5, { y: 30, d: 0.45 })
    js.push(`words('#${lid} .name .w', ${T(a) + 0.08})`, `tl.fromTo('#${lid} .num', { opacity: 0 }, { opacity: 1, duration: 0.3 }, ${T(a)})`)
  })

  // q68–72, the fill: the board cut through eight themes, half a beat each, full frame (the take changes one every
  // 0.7 s: each cut lands on the next).
  for (let i = 0; i < 8; i++)
    follow(68 + i / 2, 68.5 + i / 2, { take: 'board-themes', after: 0.7 * (i + 1) + 0.15, focus: [720, 375], zoom: [1.05, 1.05], sound: 0 })
  // Its name on punch's black tag: white type alone vanished on the light themes.
  html.push(`<div id="themes-tag" class="tag"><span>Eleven themes</span><em>light and dark</em></div>`)
  js.push(`on('#themes-tag', ${T(68)}, ${T(72)})`, `tl.fromTo('#themes-tag span', { x: -60, opacity: 0 }, { x: 0, opacity: 1, duration: 0.2, ease: 'expo.out' }, ${T(68)})`, `tl.fromTo('#themes-tag em', { opacity: 0 }, { opacity: 1, duration: 0.25 }, ${T(68) + 0.12})`)
  readAt.push(T(68) + 0.6)
  fx('glitch-3', T(68), 0.2)

  // q72–88: the silence, in light: what's new, a window each, its name over it; then the line about running it.
  layer(72, 88, '', 'paper')
  const NEW = [['subgroups', 'Acme\'s members', 0.5, 'Subgroups', 'organizations within organizations', 'acme/clients'], ['confidential', '', 1, 'Confidential issues', 'on public repositories', 'acme/website/issues/new'], ['snippets', '', 1, 'Snippets', 'gists, with history', 'snippets/new']]
  const NW = 1180
  NEW.forEach(([clip, cap, after, name, sub, path], i) => {
    const a = 72 + 4 * i
    const lid = layer(a, a + 4, `${place((1920 - NW) / 2, 330, win(view(a, a + 4, { w: NW, h: NW / 1.92, clip, cap, after }), { url: `${HOST}/${path}`, cls: 'soft' }))}<div class="newname">${i === 0 ? `<div class="kicker">${words('New in Kova')}</div>` : ''}<div class="t">${words(name)}</div><div class="sub">${esc(sub)}</div></div>`, 'ink')
    rise(`#${lid} .at`, a, { y: 50 })
    js.push(`words('#${lid} .t .w', ${T(a) + 0.05})`, `tl.fromTo('#${lid} .sub', { opacity: 0 }, { opacity: 1, duration: 0.3 }, ${T(a) + 0.25})`)
  })
  type(84, 88, [[84, words('One Node process.')], [85.5, words('One SQLite file.')]], 'mid ink')

  // q88–108: dark again; a desktop's, a tablet's and a phone's frame rise, dark; on the drop they light up with a flash,
  // the same page on each (devices.mjs's clip, each its part of it), the board, then the issues.
  const dark = layer(88, 92, trio(88, 92, 'devices-board', { lit: false }))
  ;[0, 1, 2].forEach(i => rise(`#${dark} .at:nth-child(${i + 1})`, 88 + i * 0.5, { y: 80, d: 0.7 }))
  type(88, 92, [[88.5, `${words('One container')} <span class="w accent">to run.</span>`]], 'head')
  const lit = layer(92, 100, trio(92, 100, 'devices-board'))
  js.push(`tl.fromTo('#${lit} .dev', { opacity: 0 }, { opacity: 1, duration: 0.35, ease: 'power2.out', stagger: 0.08 }, ${T(92)})`)
  type(92.5, 99.5, [[92.5, `${words('On every')} <span class="w accent">screen.</span>`]], 'foot')
  layer(100, 108, trio(100, 108, 'devices-issues'))
  flash(92, 0.45, 0.4)
  fx('whoosh-cinematic', T(88), 0.2)
  fx('impact-bass-1', T(92), 0.55)

  // q108–120: three rows of windows drifting past, the middle one the other way.
  const ROWS = [
    [['code', 'Highlighted code', 1], ['board', 'Drag a card', 1], ['issues', 'Milestones', 0.5], ['wiki', 'The wiki', 2], ['commits', 'A commit', 1]],
    [['review', 'Files changed', 2], ['time-report', 'This week', 1.5], ['settings', 'Eleven themes', 3], ['org-board', 'The organization', 1], ['admin', 'A theme from one colour', 1.5]],
    [['pull', 'Pull requests:', 0.5], ['subgroups', 'They nest', 1], ['edit', 'Small changes', 2], ['refs', 'Releases', 1], ['new-issue', 'Markdown with a toolbar', 1.5]],
  ]
  const RW = 560
  const RH = Math.round(RW / 1.92)
  const rows = ROWS.map((row, r) => `<div class="row" style="top:${60 + r * (RH + 44 + 34)}px">${row.map(([clip, cap, after]) => win(view(108, 120, { w: RW, h: RH, clip, cap, after, rate: 1, to: [720, 375, 1] }), { url: HOST, cls: 'small' })).join('')}</div>`).join('')
  const drift = layer(108, 120, rows)
  ROWS.forEach((_, r) => js.push(`tl.fromTo('#${drift} .row:nth-child(${r + 1})', { x: ${r % 2 ? -900 : -100} }, { x: ${r % 2 ? -100 : -900}, duration: ${(T(12)).toFixed(3)}, ease: 'none' }, ${T(108)})`))
  js.push(`tl.fromTo('#${drift}', { opacity: 0 }, { opacity: 1, duration: 0.4 }, ${T(108)})`)

  // q120–end: the mark again, settled, and the end card.
  const endMark = layer(120, END / BEAT, `<div class="mark end">${MARK}</div>`)
  js.push(`tl.fromTo('#${endMark} .mark', { scale: 0.8, opacity: 0, y: 40 }, { scale: 1, opacity: 1, y: 0, duration: 1.2, ease: 'expo.out' }, ${T(120)})`)
  wordmark(124, END / BEAT, 'A lightweight self-hosted git forge, with a UI people enjoy using.', { chips: ['One container', 'One SQLite file', 'AGPL-3.0'], cls: 'end' })
  fx('impact-bass-2', T(124) - 0.12, 0.55)

  css.push(`
#ground { position: absolute; inset: 0; z-index: 0; background: #070b16; overflow: hidden; }
#ground .glow { position: absolute; inset: -300px; background: radial-gradient(900px 600px at 35% 30%, rgba(47,107,219,.32), transparent 70%), radial-gradient(700px 500px at 75% 80%, rgba(255,138,61,.12), transparent 70%); }
#ground .dots { position: absolute; inset: 0; background-image: radial-gradient(rgba(255,255,255,.07) 1.2px, transparent 1.4px); background-size: 28px 28px; }

.lens { border-radius: 14px; overflow: hidden; box-shadow: 0 30px 70px -10px rgba(0,0,0,.7), 0 0 0 3px var(--spark); }
.feat { position: absolute; left: 130px; top: 0; bottom: 0; width: 560px; display: flex; flex-direction: column; justify-content: center; }
.feat.right { left: auto; right: 80px; width: 500px; }
.feat .num { font: 700 30px/1 'JetBrains Mono', monospace; color: var(--spark); letter-spacing: .1em; margin-bottom: 26px; }
.feat .name { font-size: 104px; font-weight: 900; letter-spacing: -.045em; line-height: .98; }

.tag { position: absolute; left: 80px; top: 70px; z-index: 6; display: flex; flex-direction: column; align-items: flex-start; gap: 14px; visibility: hidden; opacity: 0; }
.tag span { display: inline-block; padding: 14px 28px 18px; background: #000; color: #fff; font-size: 84px; font-weight: 900; letter-spacing: -.035em; line-height: 1; text-transform: uppercase; box-shadow: 10px 10px 0 var(--spark); }
.tag em { margin-left: 4px; padding: 8px 16px 10px; border-radius: 8px; background: rgba(0,0,0,.84); color: #fff; font-size: 34px; font-style: normal; font-weight: 700; }

.paper { z-index: 1; background: #f4f1ea; }
.ink { color: #12151c; }
.newname { position: absolute; left: 0; right: 0; top: 70px; text-align: center; }
.newname .kicker { font-size: 26px; margin-bottom: 16px; }
.newname .t { font-size: 96px; font-weight: 900; letter-spacing: -.045em; line-height: 1; }
.newname .sub { margin-top: 14px; font-size: 34px; font-weight: 600; color: #4a5160; }
.type.ink .line { color: #12151c; text-shadow: none; }
.type.ink .box::before { display: none; }
`)
}
