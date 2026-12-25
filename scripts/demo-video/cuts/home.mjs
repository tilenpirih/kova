// Home: a room at night, a desk, and on the shelf a small server that is Kova's mark, its LED the orange dot. It blinks
// on, the monitor wakes, the camera flies into it, and that's the film: one bug from its issue to its release, a
// feature at a time, what it takes to run, every screen. Then back out of the monitor into the morning, and up to the
// little box, which becomes the mark. The room is room/ (Blender, then a camera in the browser); the clips are
// journey.mjs's. In beats (q, four a bar):
//   q0–20    night; the shelf, the LED on at q10; the monitor, on from q14.5, and in by q20
//   q20–52   issue, push, checks, review, merge, release: windows on a belt, each pushing the last one out
//   q52–56   the drop: the mark
//   q56–84   Ctrl+K, pictures compared, conflicts, the board, hours, themes
//   q84–104  the silence: memory at rest beside the others', three things it isn't, one command
//   q104–116 the second drop: a desktop, a tablet and a phone; phones close up
//   q116–128 dawn
//   q128–    the mark, where to find it
import { readFileSync } from 'node:fs'
import { SHOTS, TILE } from '../room/shots.js'
import { MARK, parts } from './parts.mjs'
import { CHROME, VIEW, WINDOW, windowCss, windowHtml } from './window.mjs'

// Five bars of the thin opening, the bass in, the drop and its fill, its decay and the silence, most of the second
// drop and its fill, the ending. The quiet ones louder (dB): a phone's speaker plays them, and the drop is a jump, not a
// fright.
export const EDIT = [[10, 14, 10], [15, 21, 7], [22, 22, 1], [23, 29], [54, 54], [55, 55, 3], [59, 61, 9], [62, 62, 1], [63, 67], [94, 94], [95, null]]
export const HOLD = 5
// The room is there from the first frame.
export const OPEN = true

export default function home(api) {
  const { OUT, T, END, BEAT, asset, takes, follow, esc, id, on, fx, html, js, css, readAt } = api
  const { HOST, layer } = parts(api)
  const DIR = `${OUT}journey/`
  const crops = JSON.parse(readFileSync(`${DIR}crops.json`, 'utf8'))
  const said = JSON.parse(readFileSync(`${DIR}terminal.json`, 'utf8'))
  const bench = JSON.parse(readFileSync(new URL('../../bench/results.json', import.meta.url), 'utf8')).forges
  const at = t => (+t).toFixed(3)
  const from = (sel, t, a, b, d, ease = 'expo.out') => js.push(`tl.fromTo('${sel}', ${JSON.stringify(a)}, { ...${JSON.stringify(b)}, duration: ${at(d)}, ease: '${ease}', immediateRender: false }, ${at(t)})`)
  const to = (sel, t, b, d, ease = 'power2.inOut') => js.push(`tl.to('${sel}', { ...${JSON.stringify(b)}, duration: ${at(d)}, ease: '${ease}' }, ${at(t)})`)
  const flash = (q, much, d) => js.push(`flash(${much}, ${d}, ${T(q)})`)
  /** A line of type, a word at a time; *one* in the LED's orange. */
  const line = s => s.split(' ').map(w => `<span class="w">${w.startsWith('*') || w.endsWith('*') ? `<em>${esc(w.replaceAll('*', ''))}</em>` : esc(w)}</span>`).join(' ')

  // ─── the ground behind the windows: ink, with a glow that takes each shot's colour ───

  html.unshift('<div id="ground"><i class="g blue"></i><i class="g violet"></i><i class="g warm"></i><i class="g teal"></i></div>')
  on('#ground', T(19.9), END)
  js.push(`tl.fromTo('#ground', { '--slide': '-140px' }, { '--slide': '140px', duration: ${at(END - T(20))}, ease: 'none' }, ${T(20)})`)
  const glow = (q, name, d = 0.6) => ['blue', 'violet', 'warm', 'teal'].forEach(n => to(`#ground .${n}`, T(q) - 0.1, { opacity: n === name ? 1 : 0 }, d))

  // ─── the room ───

  /** One of room/film.mjs's clips, the whole frame, from beat a to b. */
  function room(shot, a, b) {
    const rid = id('room')
    html.push(`<div id="${rid}" class="shot"><video id="${id('v')}" src="${asset(`${OUT}room/${shot}.mp4`)}" data-start="${T(a)}" data-duration="${at(Math.min(T(b) - T(a), SHOTS[shot].seconds))}" data-media-start="0" muted playsinline style="width:1920px;height:1080px"></video></div>`)
    on(`#${rid}`, T(a), T(b))
    return rid
  }
  /** Lines over the room, on beat `q` each, gone by b. */
  function over(a, b, lines, cls) {
    const lid = layer(a, b, `<div class="over ${cls}">${lines.map(([, s], i) => `<div class="l${i}">${line(s)}</div>`).join('')}</div>`, 'top')
    lines.forEach(([q], i) => js.push(`words('#${lid} .l${i} .w', ${at(T(q))})`))
    to(`#${lid} .over`, T(b) - 0.24, { opacity: 0, filter: 'blur(10px)' }, 0.24, 'power2.in')
    readAt.push(T(b) - 0.4)
    return lid
  }
  room('night', 0, 7)
  over(0, 7, [[0.6, 'Your code lives on'], [2.2, 'somebody else’s computer.']], 'mid')
  room('shelf', 7, 14)
  over(7, 14, [[8, 'Bring it'], [9, '*home*.']], 'left')
  fx('pop', T(10) - 0.02, 0.35)
  room('wake', 14, 20)
  fx('whoosh-cinematic', T(16.6), 0.22)

  // ─── a headline and a window ───

  const { w: VW, h: VH } = VIEW
  /** The headline over a window from beat a to b. */
  function say(a, b, text, cls = '') {
    const sid = id('h')
    html.push(`<div id="${sid}" class="layer head ${cls}"><h2>${line(text)}</h2></div>`)
    on(`#${sid}`, T(a), T(b))
    js.push(`words('#${sid} .w', ${at(T(a) + 0.06)})`)
    to(`#${sid} h2`, T(b) - 0.16, { opacity: 0, y: -26, filter: 'blur(8px)' }, 0.15, 'power2.in')
    readAt.push(Math.min(T(a) + 1, T(b) - 0.25))
    return sid
  }
  const clip = (a, b, take, o) => follow(a, b, { take, w: VW, h: VH, inline: true, sound: 0.2, ...o })
  const pane = (a, b, inner, cls = '') => layer(a, b, `<div class="pane ${cls}"><div class="tilt">${inner}</div></div>`)

  // ─── q20–52: one bug, from its issue to its release ───

  const STEPS = [
    [20, 25, 'A bug, *written* *down*.', `${HOST}/acme/mobile-app/issues`, (a, b) => clip(a, b, 'issue', { after: 0.75, rate: 2.45, zoom: [1, 1.3], way: [[0, 600, 312], [1.3, 600, 312], [2.6, 440, 330], [3, 440, 380], [4.6, 480, 430], [5.1, 520, 270]] })],
    [25, 30, '*Pushed*. It answers with a link.', null, (a, b, q) => terminal(q)],
    [30, 35, '*Checked*, on your own runners.', `${HOST}/acme/mobile-app/actions`, (a, b) => clip(a, b, 'checks', { after: 0.1, rate: 2.05, zoom: [1.12, 1.24], focus: [500, 390] })],
    [35, 41, '*Reviewed*, on the line itself.', `${HOST}/acme/mobile-app/pull/13`, (a, b) => halves(a, b - 3, b, clip(a, b - 3, 'review', { after: 2.3, rate: 1.65, zoom: [1.2, 1.5] }), clip(b - 3, b, 'review', { after: 5.95, rate: 1.4, zoom: [1.1, 1.4] }))],
    [41, 46, '*Merged*. The issue closes itself.', `${HOST}/acme/mobile-app/pull/13`, (a, b) => clip(a, b, 'merge', { after: 0.3, rate: 1.85, zoom: [1.05, 1.4] })],
    [46, 52, '*Released*, notes and all.', `${HOST}/acme/mobile-app/releases`, (a, b) => clip(a, b, 'release', { after: 0.9, rate: 2.1, zoom: [1.06, 1.24], way: [[0, 1000, 230], [0.7, 1000, 230], [1.4, 594, 220], [2.5, 520, 470], [3.9, 560, 480], [4.5, 560, 400], [4.9, 470, 380]] })],
  ]
  /** Two takes in one window, one after the other. */
  function halves(a, m, b, one, two) {
    const hid = id('u')
    on(`#${hid}a`, T(a), T(m))
    on(`#${hid}b`, T(m), T(b) + 0.5)
    return `<div class="cuts"><div id="${hid}a">${one}</div><div id="${hid}b">${two}</div></div>`
  }
  /** Alice's laptop: what git really said (journey.mjs's push), typed out. The demo's address becomes the film's. */
  function terminal(a) {
    const clean = s => s.replace(/\x1B\[[\d;]*m/g, '').replace(/ {2,}$/gm, '').replaceAll('http://localhost:3003', `https://${HOST}`).replace('ssh://localhost:2225/', `${HOST}:`) // eslint-disable-line no-control-regex
    const tid = id('m')
    const cmd = (n, text) => `<div class="cmd c${n}"><b>mobile-app</b> <i>fix/last-slot</i> $ ${[...text].map(c => `<s>${esc(c)}</s>`).join('')}</div>`
    const out = (n, text) => `<div class="out o${n}">${esc(text).replace(/(https:\/\/\S+)/, '<u>$1</u>')}</div>`
    const typed = (n, t, d, len) => {
      js.push(`tl.fromTo('#${tid} .c${n}', { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.01 }, ${at(t - 0.12)})`, `tl.fromTo('#${tid} .c${n} s', { opacity: 0 }, { opacity: 1, duration: 0.01, stagger: ${(d / len).toFixed(4)} }, ${at(t)})`)
      fx('typing', t, 0.25)
    }
    const shown = (n, t) => js.push(`tl.fromTo('#${tid} .o${n}', { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.01 }, ${at(t)})`)
    const commit = 'git commit -am "Show the last slot of the day"'
    const t = T(a)
    typed(1, t + 0.05, 0.5, commit.length)
    shown(1, t + 0.7)
    typed(2, t + 0.9, 0.16, 8)
    shown(2, t + 1.2)
    from(`#${tid} u`, t + 1.5, { backgroundSize: '0% 100%' }, { backgroundSize: '100% 100%' }, 0.4, 'power2.out')
    return `<div id="${tid}" class="win big term"><div class="chrome"><i></i><i></i><i></i><span class="url"><b>alice@laptop</b></span></div>
      <pre>${cmd(1, commit)}${out(1, clean(said.commit))}${cmd(2, 'git push')}${out(2, clean(said.push).split('\n').filter(l => l.trim() !== 'remote:').join('\n'))}</pre></div>`
  }
  const PUSH = 0.42 // s: a window in, the last one out, in one movement on the beat
  STEPS.forEach(([a, b, text, url, make], i) => {
    const last = i === STEPS.length - 1
    const lead = i ? 0.45 : 0
    const inner = make(a - lead, b + (last ? 0 : 0.45), a)
    const lid = pane(a - lead, b + (last ? 0 : 0.45), url ? windowHtml(inner, url) : inner)
    if (i) {
      from(`#${lid} .pane`, T(a) - PUSH / 2, { x: 1900, filter: 'blur(16px)' }, { x: 0, filter: 'blur(0px)' }, PUSH, 'power3.inOut')
      from(`#${lid} .tilt`, T(a) - PUSH / 2, { transformPerspective: 2400, rotationY: -22 }, { rotationY: 0 }, PUSH + 0.35, 'power2.out')
      fx('whoosh-short', T(a) - 0.24, 0.17)
    }
    else {
      // Out of the monitor: the frame the room left us in, easing down to its place under the headline.
      from(`#${lid} .pane`, T(a), { x: 0, y: -(WINDOW.y + WINDOW.h / 2 - 540), scale: 1920 / WINDOW.w }, { x: 0, y: 0, scale: 1 }, 0.75, 'expo.inOut')
      from(`#${lid} .win`, T(a), { borderRadius: 0 }, { borderRadius: 18 }, 0.5, 'power2.inOut')
    }
    js.push(`tl.fromTo('#${lid} .win', { scale: 1 }, { scale: 1.018, duration: ${at(T(b) - T(a) - 0.3)}, ease: 'none' }, ${at(T(a) + 0.3)})`)
    if (!last)
      to(`#${lid} .pane`, T(b) - PUSH / 2, { x: -1900, filter: 'blur(16px)' }, PUSH, 'power3.inOut')
    else
      to(`#${lid} .pane`, T(b) - 0.3, { scale: 0.7, opacity: 0, filter: 'blur(14px)' }, 0.3, 'power2.in')
    // The first window comes out of the monitor over the whole frame: its headline once there's room.
    const sid = say(i ? a : a + 0.8, b, text)
    if (!i)
      from(`#${sid}`, T(a + 0.8), { y: -60 }, { y: 0 }, 0.6)
  })

  // ─── q52–56: the drop; the mark ───

  const signs = (a, b, inner, cls) => layer(a, b, `<div class="sign">${MARK}</div><div class="kova"><div class="name">${[...'Kova'].map(c => `<span class="c">${c}</span>`).join('')}</div>${inner}</div>`, cls)
  const mark = signs(52, 56, `<div class="what">${line('All in one place. *Yours*.')}</div>`)
  js.push(
    `tl.fromTo('#${mark} .sign', { scale: 1.6 }, { scale: 1, duration: 0.55, ease: 'expo.out' }, ${T(52)})`,
    `tl.fromTo('#${mark} path', { strokeDashoffset: 1 }, { strokeDashoffset: 0, duration: 0.35, ease: 'power2.out', stagger: 0.07 }, ${T(52)})`,
    `tl.fromTo('#${mark} .c', { opacity: 0, y: 40, filter: 'blur(10px)' }, { opacity: 1, y: 0, filter: 'blur(0px)', duration: 0.4, ease: 'expo.out', stagger: 0.05 }, ${T(52) + 0.1})`,
    `words('#${mark} .what .w', ${T(52.7)})`,
  )
  readAt.push(T(55))
  to(`#${mark} .sign, #${mark} .kova`, T(56) - 0.2, { scale: 1.25, opacity: 0, filter: 'blur(14px)' }, 0.2, 'power2.in')
  flash(52, 0.5, 0.5)
  fx('impact-bass-1', T(52), 0.7)

  // ─── q56–84: a feature at a time ───

  // Ctrl+K: two keys in front of the window, pressed.
  glow(56, 'violet')
  const k = pane(56, 60, windowHtml(clip(56, 60, 'palette', { after: 0.35, rate: 1.75, zoom: [1.05, 1.35] }), `${HOST}/acme/kova`))
  js.push(`tl.fromTo('#${k} .tilt', { transformPerspective: 2000, rotationX: 24, y: 260, scale: .92, opacity: 0 }, { rotationX: 0, y: 0, scale: 1, opacity: 1, duration: 0.6, ease: 'expo.out' }, ${T(56)})`)
  html.push(`<div id="keys" class="layer keys"><kbd>Ctrl</kbd><kbd>K</kbd></div>`)
  on('#keys', T(56), T(60))
  js.push(`tl.fromTo('#keys kbd', { y: 260, opacity: 0, rotation: -8 }, { y: 0, opacity: 1, rotation: 0, duration: 0.35, ease: 'back.out(1.6)', stagger: 0.06 }, ${T(56)})`, `tl.to('#keys kbd', { y: 16, boxShadow: '0 2px 0 #aab4c8, 0 10px 24px rgba(0,0,0,.5)', duration: 0.07, stagger: 0.04, yoyo: true, repeat: 1, repeatDelay: 0.08 }, ${at(T(57) - 0.05)})`, `tl.to('#keys kbd', { y: 420, opacity: 0, duration: 0.35, ease: 'power2.in', stagger: 0.03 }, ${T(58.2)})`)
  fx('key-press', T(57) - 0.05, 0.4)
  say(56, 60, '*Two* *keys* to anywhere.')
  to(`#${k} .pane`, T(60) - 0.2, { scale: 1.15, opacity: 0, filter: 'blur(14px)' }, 0.2, 'power2.in')

  // A picture before and after.
  glow(60, 'warm')
  const p = pane(60, 65, windowHtml(clip(60, 65, 'picture', { after: 2.6, rate: 1.9, zoom: [1.3, 1.3], focus: [600, 300], sound: 0, rings: false }), `${HOST}/acme/website/pull/21/files`))
  js.push(`tl.fromTo('#${p} .pane', { scale: 1.14, filter: 'blur(12px)' }, { scale: 1, filter: 'blur(0px)', duration: 0.5, ease: 'expo.out' }, ${T(60)})`)
  say(60, 65, 'Pictures, *compared*.')
  to(`#${p} .pane`, T(65) - PUSH / 2, { x: -1900, filter: 'blur(16px)' }, PUSH, 'power3.inOut')

  // A conflict, settled where it's shown.
  glow(65, 'teal')
  const c = pane(64.55, 70, windowHtml(clip(64.55, 70, 'conflict', { after: 1.2, rate: 1.75, zoom: [1.12, 1.4], way: [[0, 440, 450], [2.9, 440, 520], [3.5, 800, 430], [3.9, 700, 420], [4.4, 460, 380]] }), `${HOST}/acme/website/pull/26`))
  from(`#${c} .pane`, T(65) - PUSH / 2, { x: 1900, filter: 'blur(16px)' }, { x: 0, filter: 'blur(0px)' }, PUSH, 'power3.inOut')
  fx('whoosh-short', T(65) - 0.24, 0.17)
  say(65, 70, 'Conflicts, *settled* *here*.')
  to(`#${c} .pane`, T(70) - 0.22, { y: 1000, filter: 'blur(14px)' }, 0.22, 'power2.in')

  // The board from above, a card on its way to Done.
  glow(70, 'blue')
  const b = pane(70, 75, windowHtml(clip(70, 75, 'board', { after: 0.3, rate: 1.5, zoom: [1.02, 1.2], sound: 0 }), `${HOST}/acme/website/board`))
  js.push(`tl.fromTo('#${b} .tilt', { transformPerspective: 2600, rotationX: 48, rotationZ: -22, scale: .95, y: 260, opacity: 0 }, { rotationX: 26, rotationZ: -9, scale: 1, y: 10, opacity: 1, duration: 0.65, ease: 'expo.out' }, ${T(70)})`, `tl.to('#${b} .tilt', { rotationX: 10, rotationZ: -3, y: 0, duration: ${T(4.2)}, ease: 'power1.inOut' }, ${T(70.8)})`)
  say(70, 75, 'Drop it in Done. It’s *closed*.')
  fx('whoosh-short', T(70) - 0.1, 0.17)
  fx('pop', T(70) + 1.55, 0.25)
  to(`#${b} .pane`, T(75) - 0.2, { x: -1900, filter: 'blur(16px)' }, 0.22, 'power2.in')

  // Hours, and what they come to.
  glow(75, 'warm')
  const hours = pane(75, 79, `${windowHtml(clip(75, 79, 'hours', { after: 0.35, rate: 1.7, zoom: [1.15, 1.36], aim: [[1.2, 860, 400], [2.4, 830, 330], [4.4, 830, 330]] }), `${HOST}/time`)}`)
  html.push(`<div id="sum" class="layer sum"><b>€<span id="total">0</span></b><small>${esc('155 h 40 min × €65')}</small></div>`)
  on('#sum', T(75), T(79))
  js.push(`tl.fromTo('#${hours} .pane', { x: 1900, filter: 'blur(16px)' }, { x: 0, filter: 'blur(0px)', duration: 0.5, ease: 'expo.out' }, ${T(75)})`, `tl.fromTo('#sum', { y: 80, scale: .9 }, { y: 0, scale: 1, duration: 0.5, ease: 'back.out(1.5)' }, ${at(T(75) + 0.35)})`, `tl.fromTo('#sum b, #sum small', { opacity: 0 }, { opacity: 1, duration: 0.25 }, ${at(T(75) + 0.35)})`)
  // Text set from a number: seeking to any frame gives the same figure.
  js.push(`{ const o = { v: 0 }; tl.fromTo(o, { v: 0 }, { v: 10118, duration: 1, ease: 'power3.out', onUpdate: () => { document.getElementById('total').textContent = Math.round(o.v).toLocaleString('en-GB') } }, ${at(T(75) + 0.4)}) }`)
  say(75, 79, 'Hours, and what they’re *worth*.')
  fx('whoosh-short', T(75) - 0.1, 0.17)
  to(`#${hours} .pane`, T(79) - 0.18, { opacity: 0, scale: 1.08, filter: 'blur(12px)' }, 0.18, 'power2.in')
  to('#sum', T(79) - 0.18, { opacity: 0, y: 60 }, 0.18, 'power2.in')

  // Eleven themes in one window: the dark ones, then the light, wiped so it gets bright once.
  glow(79, 'violet')
  const WIPE = [['tokyo', 'dark'], ['dracula', 'dark'], ['gruvbox', 'dark'], ['forest', 'dark'], ['nord', 'dark'], ['rosepine', 'light'], ['catppuccin', 'light'], ['solarized', 'light'], ['kova', 'light']]
  const th = pane(79, 84, windowHtml(`<div class="wipes" style="width:${VW}px;height:${VH}px">${WIPE.map(([n, s], i) => `<img class="y${i}" src="${asset(`${DIR}themes/${n}-${s}.jpg`)}">`).join('')}</div>`, `${HOST}/acme/kova`))
  js.push(`tl.fromTo('#${th} .pane', { scale: .9, opacity: 0 }, { scale: 1, opacity: 1, duration: 0.35, ease: 'expo.out' }, ${T(79)})`)
  WIPE.forEach((_, i) => i && js.push(`tl.fromTo('#${th} .y${i}', { clipPath: 'polygon(0% 0%, 0% 0%, -20% 100%, 0% 100%)' }, { clipPath: 'polygon(0% 0%, 120% 0%, 100% 100%, 0% 100%)', duration: ${(BEAT * 0.45).toFixed(3)}, ease: 'power2.inOut' }, ${T(79.4 + i * 0.5)})`))
  say(79, 84, '*Eleven* *themes*, light and dark.')
  to(`#${th} .pane`, T(84) - 0.25, { opacity: 0, scale: 0.86, filter: 'blur(14px)' }, 0.25, 'power2.in')

  // ─── q84–104: what it takes ───

  glow(84, 'blue', 0.8)
  const hook = (a, z, s, cls = '') => {
    const hid = layer(a, z, `<div class="hook ${cls}"><div>${line(s)}</div></div>`)
    js.push(`words('#${hid} .w', ${at(T(a) + 0.03)})`)
    to(`#${hid} .hook`, T(z) - 0.16, { opacity: 0, filter: 'blur(12px)', y: -30 }, 0.15, 'power2.in')
    readAt.push(Math.min(T(a) + 0.9, T(z) - 0.25))
    return hid
  }
  hook(84, 87, 'What does it *need*?')
  // Memory at rest, one scale from zero: the longest bar as wide as the frame allows, the rest are what they are beside it.
  const RAM = [['kova', 'Kova'], ['forgejo', 'Forgejo'], ['gitea', 'Gitea'], ['gitlab', 'GitLab']].map(([key, name]) => ({ name, mb: bench[key].idleEmpty.memMB, version: bench[key].version.replace(/\+.*/, '') })).sort((x, y) => x.mb - y.mb)
  const FULL = 1450
  const most = Math.max(...RAM.map(r => r.mb))
  const chart = layer(87, 94, `<div class="ram"><h3>${line('Memory at rest')}</h3>${RAM.map((r, i) => `<div class="r r${i} ${r.name === 'Kova' ? 'us' : ''}"><span class="n">${r.name}</span><i style="width:${(r.mb / most * FULL).toFixed(1)}px"></i><span class="v">${Math.round(r.mb).toLocaleString('en-GB')} MB</span></div>`).join('')}<small>${esc(`One machine, freshly started, each in its own container, December 2026: ${RAM.map(r => `${r.name} ${r.version}`).join(', ')}. Measured by scripts/bench in the repository.`)}</small></div>`)
  js.push(`words('#${chart} h3 .w', ${T(87)})`)
  RAM.forEach((r, i) => {
    const t = T(87.4 + i * 0.8)
    const long = i === RAM.length - 1
    js.push(`tl.fromTo('#${chart} .r${i}', { opacity: 0, x: -30 }, { opacity: 1, x: 0, duration: 0.3, ease: 'expo.out' }, ${t})`, `tl.fromTo('#${chart} .r${i} i', { scaleX: 0 }, { scaleX: 1, duration: ${long ? 1 : 0.3}, ease: '${long ? 'power2.inOut' : 'expo.out'}' }, ${t})`)
    if (long)
      js.push(`tl.fromTo('#${chart} .r${i} .v', { opacity: 0 }, { opacity: 1, duration: 0.2 }, ${at(t + 0.85)})`)
    fx('pop', t, 0.14)
  })
  js.push(`tl.fromTo('#${chart} small', { opacity: 0 }, { opacity: 1, duration: 0.4 }, ${T(87.4)})`)
  readAt.push(T(92.6))
  to(`#${chart} .ram`, T(94) - 0.2, { opacity: 0, filter: 'blur(12px)' }, 0.2, 'power2.in')
  hook(94, 96, 'One *process*.', 'huge')
  hook(96, 98, 'One *database* file.', 'huge')
  hook(98, 100, 'No *telemetry*.', 'huge')
  ;[94, 96, 98].forEach(q => fx('pop', T(q), 0.2))
  const UP = 'docker compose up -d'
  const upl = layer(100, 104, `<div class="up"><span class="d">$</span> ${[...UP].map(ch => `<s>${ch === ' ' ? '&nbsp;' : ch}</s>`).join('')}<i class="caret"></i></div>`)
  js.push(`tl.fromTo('#${upl} s', { display: 'none' }, { display: 'inline', duration: 0.01, stagger: ${(T(2.4) / UP.length).toFixed(4)} }, ${at(T(100) + 0.1)})`)
  js.push(`tl.to('#${upl} .up', { scale: 1.5, opacity: 0, filter: 'blur(16px)', duration: 0.22, ease: 'power2.in' }, ${at(T(104) - 0.22)})`)
  readAt.push(T(103.2))
  fx('typing', T(100) + 0.1, 0.35)
  fx('whoosh-cinematic', T(102), 0.2)

  // ─── q104–116: every screen ───

  /** A device's part of a recording (2880 × 1500 px) in a frame w wide. */
  const device = (name, key, a, z, w, cls, rate = 1, after = 0) => {
    const c = crops[name][key]
    const s = w / c.w
    const file = takes.clips.find(t => t.name === name).file
    return `<div class="frame ${cls}"><div class="dev" style="width:${w}px;height:${Math.round(c.h * s)}px"><div class="crop" style="width:2880px;height:1500px;transform:translate(${(-c.x * s).toFixed(2)}px,${(-c.y * s).toFixed(2)}px) scale(${s.toFixed(5)})"><video id="${id('v')}" src="${asset(file)}" data-start="${T(a)}" data-duration="${at(T(z) - T(a))}" data-media-start="${after}" data-playback-rate="${rate}" muted playsinline></video></div></div></div>`
  }
  const box = (x, y, inner) => `<div class="at" style="left:${x}px;top:${y}px">${inner}</div>`
  const d = layer(104, 110, `<div class="trio">${box(130, 236, device('devices', 'desk', 104, 110, 1130, 'desk', 1.6, 0.4))}${box(1090, 356, device('devices', 'tab', 104, 110, 470, 'tab', 1.6, 0.4))}${box(1490, 436, device('devices', 'phone', 104, 110, 280, 'phone', 1.6, 0.4))}</div>`)
  ;[1, 2, 3].forEach(i => js.push(`tl.fromTo('#${d} .at:nth-child(${i})', { y: 760, transformPerspective: 2200, rotationX: -36, rotation: ${[0, -4, 6, 9][i]} }, { y: 0, rotationX: 0, rotation: 0, duration: 0.75, ease: 'expo.out' }, ${at(T(104) + (i - 1) * 0.09)})`))
  js.push(`tl.fromTo('#${d} .trio', { scale: 1 }, { scale: 1.05, duration: ${T(6)}, ease: 'none' }, ${T(104)})`)
  say(104, 110, 'Every *screen*.')
  to(`#${d} .trio`, T(110) - 0.24, { x: -1900, filter: 'blur(14px)' }, 0.24, 'power2.in')
  flash(104, 0.45, 0.45)
  fx('impact-bass-1', T(104), 0.6)

  glow(110, 'teal')
  const ph = layer(110, 116, `<div class="fan">${['p1', 'p0', 'p2', 'p3'].map((key, i) => box(170 + i * 408, 250 + [70, 0, 0, 70][i], device('phones', key, 110, 116, 352, 'phone big', 1.5, 0.3))).join('')}</div>`)
  ;[1, 2, 3, 4].forEach(i => js.push(`tl.fromTo('#${ph} .at:nth-child(${i})', { x: 1700, transformPerspective: 1800, rotationY: -50 }, { x: 0, rotationY: ${[0, 18, 6, -6, -18][i]}, duration: 0.7, ease: 'expo.out' }, ${at(T(110) - 0.05 + (i - 1) * 0.06)})`, `tl.to('#${ph} .at:nth-child(${i})', { rotationY: ${[0, 9, 3, -3, -9][i]}, y: -26, duration: ${T(4.5)}, ease: 'none' }, ${T(111.5)})`))
  say(110, 116, 'Review it from the *train*.')
  to(`#${ph} .fan`, T(116) - 0.22, { scale: 1.3, opacity: 0, filter: 'blur(14px)' }, 0.22, 'power2.in')
  fx('whoosh', T(110) - 0.15, 0.18)

  // ─── q116–: morning, and the little box ───

  room('dawn', 116, 128.6)
  // On the wall beside the server it's about.
  over(120.6, 124.4, [[120.9, 'Your code lives *here* now.']], 'here')
  glow(117, 'blue')
  fx('whoosh-cinematic', T(115.7), 0.2)
  fx('whoosh-cinematic', T(125.2), 0.2)

  // The server's front is where the mark is (room/shots.js TILE): the room goes, the mark stays.
  const e = signs(128, END / BEAT, `<div class="what">${line('The self-hosted git forge people enjoy using.')}</div><div class="where"><span>kova.tilenpirih.com</span><span>github.com/tilenpirih/kova</span></div>`, 'end')
  html.push('<div id="night" class="layer"></div>')
  on('#night', T(128), END)
  js.push(
    `tl.fromTo('#night', { opacity: 0 }, { opacity: 1, duration: 0.55, ease: 'power2.out' }, ${T(128)})`,
    `tl.fromTo('#${e} .c', { opacity: 0, y: 40, filter: 'blur(10px)' }, { opacity: 1, y: 0, filter: 'blur(0px)', duration: 0.4, ease: 'expo.out', stagger: 0.05 }, ${at(T(128) + 0.15)})`,
    `words('#${e} .what .w', ${at(T(128) + 0.6)})`,
    `tl.fromTo('#${e} circle', { scale: 1, transformOrigin: '50% 50%' }, { scale: 1.16, duration: 0.5, ease: 'sine.inOut', yoyo: true, repeat: 5 }, ${at(T(128) + 0.4)})`,
    `tl.fromTo('#${e} .where span', { opacity: 0, y: 16 }, { opacity: 1, y: 0, duration: 0.45, ease: 'expo.out', stagger: 0.12 }, ${at(T(128) + 1.2)})`,
  )
  readAt.push(T(128) + 2.4)
  fx('impact-bass-2', T(128) - 0.12, 0.5)

  css.push(windowCss, `
.layer.top { z-index: 6; }
em { font-style: normal; color: var(--spark); }
#ground { --slide: 0px; position: absolute; inset: 0; overflow: hidden; visibility: hidden; background: radial-gradient(120% 90% at 50% 0%, #13204a 0%, #080c18 72%); }
#ground .g { position: absolute; inset: -300px; opacity: 0; transform: translateX(var(--slide)); }
#ground .g.blue { opacity: 1; }
#ground .blue { background: radial-gradient(1100px 760px at 1260px 900px, rgba(58,120,240,.75), transparent); }
#ground .violet { background: radial-gradient(1100px 760px at 1260px 900px, rgba(124,88,246,.72), transparent); }
#ground .warm { background: radial-gradient(1100px 760px at 1260px 900px, rgba(255,122,48,.56), transparent); }
#ground .teal { background: radial-gradient(1100px 760px at 1260px 900px, rgba(20,170,176,.62), transparent); }
#night { z-index: 1; background: radial-gradient(900px 640px at 50% 34%, #1c2f66 0%, #0a1022 62%, #070a14 100%); }

.over { position: absolute; font-weight: 900; letter-spacing: -.045em; line-height: 1.04; text-shadow: 0 4px 30px rgba(3,6,16,.65), 0 0 120px rgba(3,6,16,.8); }
.over.mid { inset: 0; display: flex; flex-direction: column; justify-content: center; align-items: center; text-align: center; font-size: 128px; }
.over.left { left: 150px; top: 290px; font-size: 200px; }
.over.here { left: 205px; top: 442px; font-size: 96px; white-space: nowrap; }
.hook { position: absolute; inset: 0; display: flex; flex-direction: column; justify-content: center; align-items: center; text-align: center; font-size: 128px; font-weight: 900; letter-spacing: -.045em; line-height: 1.06; }
.hook.huge { font-size: 158px; }

.head { z-index: 6; } .head h2 { position: absolute; left: 0; right: 0; top: 44px; margin: 0; text-align: center; font-size: 92px; font-weight: 900; letter-spacing: -.045em; line-height: 1.1; }
.pane { position: absolute; left: ${WINDOW.x}px; top: ${WINDOW.y}px; width: ${WINDOW.w}px; height: ${WINDOW.h}px; }
.cuts { position: relative; width: ${VW}px; height: ${VH}px; } .cuts > div { position: absolute; inset: 0; visibility: hidden; }
.wipes { position: relative; overflow: hidden; } .wipes img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; object-position: 0 0; }

.term pre { height: ${VH}px; box-sizing: border-box; margin: 0; padding: 40px 48px; background: #0c0f18; font-family: 'JetBrains Mono', monospace; font-weight: 500; font-size: 30px; line-height: 1.6; white-space: pre-wrap; word-break: break-all; color: #aab4c8; }
.term .cmd { color: #fff; } .term .cmd b { color: #7aa7ff; font-weight: 700; } .term .cmd i { color: #ff8a3d; font-style: normal; } .term s { text-decoration: none; }
.term .out { margin: 6px 0 30px; }
.term u { text-decoration: none; color: #fff; background: linear-gradient(rgba(47,107,219,.75), rgba(47,107,219,.75)) no-repeat 0 0 / 0% 100%; border-radius: 6px; }

.keys { z-index: 7; } .keys kbd { position: absolute; bottom: 150px; display: grid; place-items: center; height: 200px; min-width: 200px; padding: 0 48px; box-sizing: border-box; border-radius: 36px; background: linear-gradient(#fff, #e3e8f2); color: #10131d; font-family: Inter, sans-serif; font-weight: 800; font-size: 84px; letter-spacing: -.03em; box-shadow: 0 18px 0 #aab4c8, 0 40px 70px rgba(0,0,0,.6); }
.keys kbd:nth-child(1) { left: 690px; width: 290px; } .keys kbd:nth-child(2) { left: 1010px; width: 200px; }
.sum { z-index: 7; } #sum { inset: auto 120px 90px auto; padding: 34px 50px 38px; border-radius: 34px; background: #ff8a3d; color: #1b0d03; box-shadow: 0 40px 90px -10px rgba(0,0,0,.7); }
.sum b { display: block; font-size: 132px; font-weight: 900; letter-spacing: -.055em; line-height: 1; font-variant-numeric: tabular-nums; } .sum small { display: block; margin-top: 8px; font-size: 36px; font-weight: 700; }

.sign { position: absolute; left: ${TILE.x - TILE.size / 2}px; top: ${TILE.y - TILE.size / 2}px; width: ${TILE.size}px; height: ${TILE.size}px; filter: drop-shadow(0 30px 70px rgba(47,107,219,.55)); }
.sign svg { width: 100%; height: 100%; overflow: visible; }
.kova { position: absolute; left: 0; right: 0; top: ${TILE.y + TILE.size / 2 + 40}px; text-align: center; }
.kova .name { font-size: 190px; font-weight: 900; letter-spacing: -.05em; line-height: 1; } .kova .c { display: inline-block; }
.kova .what { margin-top: 20px; font-size: 52px; font-weight: 600; letter-spacing: -.015em; color: #d3dcee; }
.where { margin-top: 40px; display: flex; justify-content: center; gap: 22px; }
.where span { padding: 14px 32px; border-radius: 999px; font-size: 32px; font-weight: 700; border: 2px solid rgba(255,255,255,.2); background: rgba(255,255,255,.06); }
.end { z-index: 3; }

.ram { position: absolute; left: 110px; top: 130px; width: 1720px; }
.ram h3 { margin: 0 0 50px; font-size: 92px; font-weight: 900; letter-spacing: -.045em; }
.ram .r { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 22px; margin-bottom: 20px; }
.ram .n { flex: 0 0 100%; font-size: 40px; font-weight: 700; color: #c8d3e6; } .ram .v { font-size: 48px; font-weight: 800; letter-spacing: -.02em; font-variant-numeric: tabular-nums; color: #dfe6f4; }
.ram .r i { height: 48px; border-radius: 0 6px 6px 0; background: #7d8aa5; transform-origin: 0 50%; }
.ram .us .n { color: #fff; font-size: 48px; font-weight: 900; } .ram .us .v { color: var(--spark); font-size: 68px; font-weight: 900; } .ram .us i { background: var(--spark); }
.ram small { display: block; margin-top: 40px; font-size: 26px; line-height: 1.4; color: #a3afc7; }
.up { position: absolute; inset: 0; display: flex; align-items: center; justify-content: center; white-space: pre; font-family: 'JetBrains Mono', monospace; font-weight: 700; font-size: 122px; line-height: 1; letter-spacing: -.05em; } .up .d { color: var(--spark); margin-right: 40px; } .up s { text-decoration: none; } .up .caret { width: 60px; height: 122px; margin-left: 14px; background: #fff; }

.frame.phone.big { padding: 13px; border-radius: 54px; } .frame.phone.big .dev { border-radius: 42px; }
.dev { background: #11131c; } .crop { width: auto; }
`)
  void CHROME
}
