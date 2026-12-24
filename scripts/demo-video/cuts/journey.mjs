// Journey: one bug, from the issue it's reported in to the release that fixes it, a rail under it filling as it goes;
// then what else there is, a composition of its own each; what it takes to run; every screen. An orange dot, the one in
// Kova's mark, runs through all of it: the full stop of the first line, the bug on its rail, the mark.
// Its clips are journey.mjs's, in the dark theme. The track's own, longer edit, in beats (q, four a bar):
//   q0–8     the line
//   q8–52    issue, branch, push, checks, review, merge, release
//   q52–60   "one place"; the drop: the mark, its name
//   q60–92   Ctrl+K, pictures compared, conflicts, the board, hours with a price
//   q92–104  a wall of themes
//   q104–124 the silence: memory at rest beside the others', one process and one file, one command
//   q124–140 the second drop: a desktop, a tablet and a phone; phones close up
//   q140–156 the rest of it, a word a beat, over a wall of its pages
//   q156–    the mark, where to find it
import { readFileSync } from 'node:fs'
import { MARK, parts } from './parts.mjs'

// Two bars of the thin opening, the bass in (its first four bars twice), the drop and its fill, its decay and the
// silence, the second drop and its fill, the ending.
export const EDIT = [[13, 14], [15, 18], [15, 22], [23, 33], [54, 54], [55, 55], [59, 62], [63, 69], [94, 94], [95, null]]
export const HOLD = 4.4
// No fade up from black: the first line is there from the first frame.
export const OPEN = true

export default function journey(api) {
  const { OUT, T, END, BEAT, asset, takes, follow, words, esc, id, on, fx, html, js, css, readAt } = api
  const { HOST, win, layer } = parts(api)
  const DIR = `${OUT}journey/`
  const crops = JSON.parse(readFileSync(`${DIR}crops.json`, 'utf8'))
  const said = JSON.parse(readFileSync(`${DIR}terminal.json`, 'utf8'))
  const bench = JSON.parse(readFileSync(new URL('../../bench/results.json', import.meta.url), 'utf8')).forges
  const flash = (q, from, d) => js.push(`flash(${from}, ${d}, ${T(q)})`)
  const from = (sel, at, a, b, d, ease = 'expo.out') => js.push(`tl.fromTo('${sel}', ${JSON.stringify(a)}, { ...${JSON.stringify(b)}, duration: ${d}, ease: '${ease}', immediateRender: false }, ${(+at).toFixed(3)})`)
  const to = (sel, at, b, d, ease = 'power2.inOut') => js.push(`tl.to('${sel}', { ...${JSON.stringify(b)}, duration: ${d}, ease: '${ease}' }, ${(+at).toFixed(3)})`)
  const box = (x, y, inner, cls = '') => `<div class="at ${cls}" style="left:${x}px;top:${y}px">${inner}</div>`

  // ─── the ground: ink, with a glow that takes each part's colour ───

  html.unshift('<div id="ground"><i class="g blue"></i><i class="g violet"></i><i class="g warm"></i><i class="g teal"></i></div>')
  js.push(`tl.fromTo('#ground .blue', { x: -160, y: -40 }, { x: 160, y: 60, duration: ${END.toFixed(3)}, ease: 'none' }, 0)`)
  const glow = (q, name, d = 0.9) => ['blue', 'violet', 'warm', 'teal'].forEach(n => to(`#ground .${n}`, T(q), { opacity: n === name ? 1 : 0 }, d))

  // ─── the dot ───

  html.push('<div id="dot"></div>')
  const DOT = 34
  const dotTo = (q, x, y, scale, d, ease = 'expo.inOut') => to('#dot', T(q), { x: x - DOT / 2, y: y - DOT / 2, scale }, d, ease)

  // ─── q0–8: the line ───

  const h1 = layer(0, 4, `<div class="hook"><div>${words('Your code lives on')}</div><div>${words('somebody else’s computer.')}</div></div>`)
  js.push(`words('#${h1} .hook div:nth-child(2) .w', ${T(1)})`)
  to(`#${h1} .hook`, T(4) - 0.22, { opacity: 0, filter: 'blur(12px)', scale: 0.96 }, 0.22, 'power2.in')
  readAt.push(T(3))
  const HOME = { x: 1423, y: 584 }
  const h2 = layer(4, 8, `<div class="home">${words('Bring it home')}</div>`)
  js.push(`words('#${h2} .w', ${T(4) - 0.02})`)
  to(`#${h2} .home`, T(8) - 0.25, { opacity: 0, x: -120, filter: 'blur(12px)' }, 0.25, 'power2.in')
  readAt.push(T(6))
  // It falls in, and is the full stop.
  js.push(`tl.set('#dot', { x: ${HOME.x - DOT / 2}, y: -60, scale: 1, autoAlpha: 1 }, ${T(4.6)})`, `tl.to('#dot', { y: ${HOME.y - DOT / 2}, duration: ${(BEAT * 1.4).toFixed(3)}, ease: 'bounce.out' }, ${T(4.6)})`)
  fx('pop', T(5) + 0.1, 0.22)

  // ─── q8–52: one bug, from its issue to its release ───

  const LEFT = 110
  const RIGHT = 1810
  const RAIL = 968
  const VW = 1200
  const VH = 625
  const STEPS = [
    ['Issue', 'A bug, written down.', 8, 14, `${HOST}/acme/mobile-app/issues`, (a, b) => follow(a, b, { take: 'issue', after: 0.75, rate: 2.25, zoom: [1.1, 1.32], way: [[0, 440, 280], [2.6, 440, 330], [3, 440, 380], [4.6, 480, 430], [5.1, 520, 270]], w: VW, h: VH, inline: true, sound: 0.2 })],
    ['Branch', 'Made from the issue, named after it.', 14, 20, `${HOST}/acme/mobile-app/issues/12`, (a, b) => follow(a, b, { take: 'branch', after: 0.3, rate: 1.7, zoom: [1, 1.38], way: [[0, 700, 330], [0.6, 900, 330], [1.4, 880, 330], [2.1, 640, 330], [3.6, 640, 330], [4.4, 800, 420]], w: VW, h: VH, inline: true, sound: 0.2 })],
    ['Push', 'Plain git. It answers with a link.', 20, 26, null, (a, b, beat) => terminal(beat)],
    ['Checks', 'GitHub Actions workflows, on your own runners.', 26, 32, `${HOST}/acme/mobile-app/actions`, (a, b) => follow(a, b, { take: 'checks', after: 0.1, rate: 1.75, zoom: [1.22, 1.32], focus: [500, 390], w: VW, h: VH, inline: true, sound: 0.2 })],
    ['Review', 'On the line itself. Then approved.', 32, 38, `${HOST}/acme/mobile-app/pull/13`, (a, b) => halves(a, b - 3, b, follow(a, b - 3, { take: 'review', after: 2.3, rate: 1.65, zoom: [1.3, 1.6], w: VW, h: VH, inline: true, sound: 0.2 }), follow(b - 3, b, { take: 'review', after: 5.95, rate: 1.4, zoom: [1.15, 1.5], w: VW, h: VH, inline: true, sound: 0.2 }))],
    ['Merge', 'And the issue closes itself.', 38, 44, `${HOST}/acme/mobile-app/pull/13`, (a, b) => follow(a, b, { take: 'merge', after: 0.3, rate: 1.55, zoom: [1.1, 1.5], w: VW, h: VH, inline: true, sound: 0.2 })],
    ['Release', 'Its notes, from what was merged.', 44, 52, `${HOST}/acme/mobile-app/releases`, (a, b) => follow(a, b, { take: 'release', after: 0.45, rate: 1.7, zoom: [1.12, 1.3], way: [[0, 1000, 230], [0.7, 1000, 230], [1.4, 594, 220], [2.5, 520, 470], [3.9, 560, 480], [4.5, 560, 400], [4.9, 470, 380]], w: VW, h: VH, inline: true, sound: 0.2 })],
  ]
  /** Two takes in one window, one after the other. */
  function halves(a, m, b, one, two) {
    const hid = id('u')
    on(`#${hid}a`, T(a), T(m))
    on(`#${hid}b`, T(m), T(b) + 0.5)
    return `<div class="cuts"><div id="${hid}a">${one}</div><div id="${hid}b">${two}</div></div>`
  }
  const stop = i => LEFT + (RIGHT - LEFT) * i / (STEPS.length - 1)

  /** Alice's laptop: what git really said (journey.mjs's push), typed out. The demo's address becomes the film's. */
  function terminal(a) {
    const clean = s => s.replace(/\x1B\[[\d;]*m/g, '').replace(/ {2,}$/gm, '').replaceAll('http://localhost:3003', `https://${HOST}`).replace('ssh://localhost:2225/', `${HOST}:`) // eslint-disable-line no-control-regex
    const tid = id('m')
    const cmd = (n, text) => `<div class="cmd c${n}"><b>mobile-app</b> <i>fix/last-slot</i> $ ${[...text].map(c => `<s>${esc(c)}</s>`).join('')}</div>`
    const out = (n, text) => `<div class="out o${n}">${esc(text).replace(/(https:\/\/\S+)/, '<u>$1</u>')}</div>`
    const typed = (n, at, d, len) => {
      js.push(`tl.fromTo('#${tid} .c${n}', { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.01 }, ${(at - 0.12).toFixed(3)})`, `tl.fromTo('#${tid} .c${n} s', { opacity: 0 }, { opacity: 1, duration: 0.01, stagger: ${(d / len).toFixed(4)} }, ${at.toFixed(3)})`)
      fx('typing', at, 0.25)
    }
    const shown = (n, at) => js.push(`tl.fromTo('#${tid} .o${n}', { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.01 }, ${at.toFixed(3)})`)
    const commit = 'git commit -am "Show the last slot of the day"'
    const t = T(a)
    typed(1, t + 0.12, 0.6, commit.length)
    shown(1, t + 0.86)
    typed(2, t + 1.1, 0.18, 8)
    shown(2, t + 1.55)
    from(`#${tid} u`, t + 1.95, { backgroundSize: '0% 100%' }, { backgroundSize: '100% 100%' }, 0.45, 'power2.out')
    return `<div id="${tid}" class="term" style="width:${VW}px;height:${VH + 44}px"><div class="bar"><i></i><i></i><i></i><span>alice@laptop</span></div>
      <pre>${cmd(1, commit)}${out(1, clean(said.commit))}${cmd(2, 'git push')}${out(2, clean(said.push).split('\n').filter(l => l.trim() !== 'remote:').join('\n'))}</pre></div>`
  }

  const rail = layer(8, 53, `<div class="rail"><i class="track"></i><i class="fill"></i>${STEPS.map(([name], i) => `<b class="stop s${i}" style="left:${stop(i)}px">${esc(name)}</b><em class="knob k${i}" style="left:${stop(i)}px"></em>`).join('')}</div>`, 'top')
  from(`#${rail} .track`, T(8) - 0.02, { scaleX: 0 }, { scaleX: 1 }, 0.9)
  js.push(`tl.fromTo('#${rail} .stop', { opacity: 0, y: 14 }, { opacity: 0.38, y: 0, duration: 0.5, ease: 'expo.out', stagger: 0.05 }, ${T(8) + 0.1})`, `tl.fromTo('#${rail} .knob', { scale: 0 }, { scale: 1, duration: 0.5, ease: 'back.out(2)', stagger: 0.05 }, ${T(8) + 0.1})`, `tl.set('#${rail} .fill', { scaleX: 0 }, 0)`)
  dotTo(8, stop(0), RAIL, 1, 0.55, 'power3.inOut')
  STEPS.forEach(([name, text, a, b, url, clip], i) => {
    if (i) {
      dotTo(a - 0.45, stop(i), RAIL, 1, 0.5)
      to(`#${rail} .fill`, T(a - 0.45), { scaleX: i / (STEPS.length - 1) }, 0.5, 'expo.inOut')
      to(`#${rail} .s${i - 1}`, T(a) - 0.1, { opacity: 0.6, color: '#c8d3e6', scale: 1 }, 0.3)
    }
    to(`#${rail} .s${i}`, T(a) + (i ? 0 : 0.6), { opacity: 1, color: '#ffffff', scale: 1.18 }, 0.35, 'back.out(2)')
    // Its clip runs from when the window slides in, a little before the beat.
    const inner = clip(i ? a - 0.4 : a, b, a)
    const frame = url ? win(inner, { url }) : inner
    const lid = layer(a - (i ? 0.45 : 0), b, `<div class="said"><h2>${words(name)}</h2><p>${words(text)}</p></div>${box(640, 128, `<div class="tilt">${frame}</div>`)}`)
    const t = T(a)
    // In from the right along the rail, turned a little toward the words, straightening as it's watched.
    js.push(`tl.fromTo('#${lid} .at', { x: 1500, filter: 'blur(14px)' }, { x: 0, filter: 'blur(0px)', duration: 0.55, ease: 'expo.out' }, ${(t - (i ? 0.18 : 0)).toFixed(3)})`)
    js.push(`tl.fromTo('#${lid} .tilt', { transformPerspective: 2200, rotationY: -17, rotationX: 3 }, { rotationY: -5, rotationX: 1, duration: ${(T(b) - t).toFixed(3)}, ease: 'power2.out' }, ${(t - (i ? 0.18 : 0)).toFixed(3)})`)
    js.push(`words('#${lid} h2 .w', ${t.toFixed(3)})`, `words('#${lid} p .w', ${(t + 0.22).toFixed(3)})`)
    readAt.push(t + 0.9)
    // Out to the left, faster than it came.
    if (i < STEPS.length - 1) {
      to(`#${lid} .at`, T(b) - 0.24, { x: -1900, filter: 'blur(14px)' }, 0.24, 'power2.in')
      to(`#${lid} .said`, T(b) - 0.2, { x: -300, opacity: 0 }, 0.18, 'power2.in')
      fx('whoosh-short', T(b) - 0.26, 0.16)
    }
    else {
      to(`#${lid} .at`, T(b) - 0.34, { y: 160, opacity: 0, scale: 0.94, filter: 'blur(10px)' }, 0.34, 'power2.in')
      to(`#${lid} .said`, T(b) - 0.34, { opacity: 0, filter: 'blur(10px)' }, 0.3, 'power2.in')
    }
  })
  fx('whoosh-cinematic', T(8) - 0.1, 0.2)

  // ─── q52–60: one place; the drop ───

  to(`#${rail} .rail`, T(52) - 0.1, { opacity: 0, y: 40 }, 0.35, 'power2.in')
  const one = layer(52, 56, `<div class="hook"><div>${words('From issue to release,')}</div><div>${words('in one place. Yours.')}</div></div>`)
  js.push(`words('#${one} .w', ${T(52) + 0.02})`)
  readAt.push(T(54))
  to(`#${one} .hook`, T(56) - 0.2, { opacity: 0, scale: 1.12, filter: 'blur(14px)' }, 0.2, 'power2.in')
  const TILE = 340
  const MX = 960 - TILE / 2
  const MY = 190
  const spot = { x: MX + TILE * 28 / 64, y: MY + TILE / 2 }
  // The dot waits over the line, then drops to where the mark's own is.
  dotTo(51.6, 960, 300, 1, 0.5)
  dotTo(55.3, spot.x, spot.y, TILE * 12 / 64 / DOT, 0.33, 'power3.in')
  js.push(`tl.set('#dot', { autoAlpha: 0 }, ${T(56) + 0.02})`)
  const mark = layer(56, 60, `<div class="sign">${MARK}</div><div class="kova"><div class="name">${[...'Kova'].map(c => `<span class="c">${c}</span>`).join('')}</div><div class="what">${words('The self-hosted git forge.')}</div></div>`)
  js.push(
    `tl.fromTo('#${mark} .sign', { scale: 1.25 }, { scale: 1, duration: 0.6, ease: 'expo.out' }, ${T(56)})`,
    `tl.fromTo('#${mark} path', { strokeDashoffset: 1 }, { strokeDashoffset: 0, duration: 0.4, ease: 'power2.out', stagger: 0.08 }, ${T(56)})`,
    `tl.fromTo('#${mark} .c', { opacity: 0, y: 40, filter: 'blur(10px)' }, { opacity: 1, y: 0, filter: 'blur(0px)', duration: 0.4, ease: 'expo.out', stagger: 0.05 }, ${T(56) + 0.12})`,
    `words('#${mark} .what .w', ${T(56.7)})`,
  )
  readAt.push(T(58.5))
  to(`#${mark} .sign`, T(60) - 0.2, { scale: 0.8, opacity: 0, filter: 'blur(12px)' }, 0.2, 'power2.in')
  to(`#${mark} .kova`, T(60) - 0.2, { y: 60, opacity: 0, filter: 'blur(12px)' }, 0.2, 'power2.in')
  flash(56, 0.5, 0.5)
  fx('impact-bass-1', T(56), 0.7)
  fx('sparkle', T(56) + 0.1, 0.22)

  // ─── q60–92: a feature at a time, each its own picture ───

  const say = (a, b, title, text, cls) => {
    const sid = id('f')
    html.push(`<div id="${sid}" class="layer claim ${cls}"><h2>${words(title)}</h2><p>${words(text)}</p></div>`)
    on(`#${sid}`, T(a), T(b))
    js.push(`words('#${sid} h2 .w', ${T(a) + 0.05})`, `words('#${sid} p .w', ${T(a) + 0.35})`)
    readAt.push(Math.min(T(a) + 1.1, T(b) - 0.05))
    return sid
  }

  // Ctrl+K: two keys in front of the window, pressed.
  glow(60, 'violet', 0.4)
  const k = layer(60, 66, `${box(330, 96, `<div class="tilt">${win(follow(60, 66, { take: 'palette', after: 0.25, rate: 1.5, zoom: [1.12, 1.5], w: 1430, h: 745, inline: true, sound: 0.2 }), { url: `${HOST}/acme/kova` })}</div>`)}<div class="keys"><kbd>Ctrl</kbd><kbd>K</kbd></div>`)
  js.push(`tl.fromTo('#${k} .tilt', { transformPerspective: 2000, rotationX: 16, y: 180, opacity: 0 }, { rotationX: 5, y: 0, opacity: 1, duration: 0.7, ease: 'expo.out' }, ${T(60)})`, `tl.to('#${k} .tilt', { rotationX: 0, duration: 1.8, ease: 'power1.inOut' }, ${T(61.6)})`)
  js.push(`tl.fromTo('#${k} kbd', { y: 260, opacity: 0, rotation: -8 }, { y: 0, opacity: 1, rotation: 0, duration: 0.4, ease: 'back.out(1.6)', stagger: 0.07 }, ${T(60)})`, `tl.to('#${k} kbd', { y: 16, boxShadow: '0 2px 0 #aab4c8, 0 10px 24px rgba(0,0,0,.5)', duration: 0.07, stagger: 0.04, yoyo: true, repeat: 1, repeatDelay: 0.08 }, ${T(61) - 0.05})`, `tl.to('#${k} .keys', { y: 300, opacity: 0, duration: 0.4, ease: 'power2.in' }, ${T(63)})`)
  fx('key-press', T(61) - 0.05, 0.4)
  say(60, 66, 'Two keys to anywhere.', 'Any file, issue, person or setting.', 'low left')

  // A picture before and after, edge to edge.
  glow(66, 'warm', 0.4)
  const p = follow(66, 74, { take: 'picture', after: 2.45, rate: 1.38, zoom: [1.42, 1.42], focus: [600, 292], sound: 0, rings: false })
  js.push(`tl.fromTo('#${p}', { scale: 1.12, filter: 'blur(10px)' }, { scale: 1, filter: 'blur(0px)', duration: 0.6, ease: 'expo.out' }, ${T(66)})`)
  html.push(`<div id="shade" class="layer shade"></div>`)
  on('#shade', T(66), T(74))
  say(66, 74, 'Pictures, compared.', 'Drag the line: before, after.', 'low left big')
  fx('whoosh', T(66) - 0.1, 0.16)

  // A conflict, settled where it's shown.
  glow(74, 'teal', 0.4)
  const c = layer(74, 80, box(80, 150, `<div class="tilt">${win(follow(74, 80, { take: 'conflict', after: 1.25, rate: 1.5, zoom: [1.2, 1.55], w: 1240, h: 646, inline: true, sound: 0.2, way: [[0, 440, 450], [2.9, 440, 520], [3.5, 800, 430], [3.9, 700, 420], [4.4, 460, 380]] }), { url: `${HOST}/acme/website/pull/26` })}</div>`))
  js.push(`tl.fromTo('#${c} .at', { x: -1400 }, { x: 0, duration: 0.6, ease: 'expo.out' }, ${T(74) - 0.05})`, `tl.fromTo('#${c} .tilt', { transformPerspective: 2200, rotationY: 18, rotationX: 3 }, { rotationY: 5, rotationX: 1, duration: ${(T(6)).toFixed(3)}, ease: 'power2.out' }, ${T(74) - 0.05})`)
  say(74, 80, 'Conflicts, settled here.', 'This side, that side, or both.', 'right')
  fx('whoosh-short', T(74) - 0.1, 0.16)

  // The board from above, a card on its way to Done.
  glow(80, 'blue', 0.4)
  const b = layer(80, 86, `<div class="iso">${win(follow(80, 86, { take: 'board', after: 0.3, rate: 1.25, zoom: [1.08, 1.3], w: 1500, h: 781, inline: true, sound: 0 }), { url: `${HOST}/acme/website/board` })}</div>`)
  js.push(`tl.fromTo('#${b} .iso', { transformPerspective: 2600, rotationX: 52, rotationZ: -26, scale: 1.05, y: 260, opacity: 0 }, { rotationX: 36, rotationZ: -15, scale: 1.12, y: 0, opacity: 1, duration: 0.7, ease: 'expo.out' }, ${T(80)})`, `tl.to('#${b} .iso', { rotationX: 24, rotationZ: -8, scale: 1.16, duration: ${(T(5)).toFixed(3)}, ease: 'power1.inOut' }, ${T(81)})`)
  say(80, 86, 'Drop it in Done.', 'And the issue is closed.', 'low right')
  fx('whoosh-short', T(80) - 0.1, 0.16)
  fx('pop', T(80) + 1.9, 0.25)

  // Hours, and what they come to.
  glow(86, 'warm', 0.4)
  const hours = layer(86, 92, `${box(790, 170, `<div class="tilt">${win(follow(86, 92, { take: 'hours', after: 0.35, rate: 1.35, zoom: [1.35, 1.6], w: 1080, h: 562, inline: true, sound: 0.2, aim: [[1.2, 960, 400], [2.4, 930, 330], [4.4, 930, 330]] }), { url: `${HOST}/time` })}</div>`)}<div class="sum"><small>${words('155 hours this month, at €65 an hour:')}</small><b>€<span id="sum">0</span></b></div>`)
  js.push(`tl.fromTo('#${hours} .at', { x: 1400 }, { x: 0, duration: 0.6, ease: 'expo.out' }, ${T(86) - 0.05})`, `tl.fromTo('#${hours} .tilt', { transformPerspective: 2200, rotationY: -18, rotationX: 3 }, { rotationY: -6, rotationX: 1, duration: ${T(6).toFixed(3)}, ease: 'power2.out' }, ${T(86) - 0.05})`)
  js.push(`words('#${hours} small .w', ${T(86) + 0.05})`, `tl.fromTo('#${hours} b', { opacity: 0, y: 40 }, { opacity: 1, y: 0, duration: 0.4, ease: 'expo.out' }, ${T(86) + 0.25})`)
  // Text set from a number: seeking to any frame gives the same figure.
  js.push(`{ const o = { v: 0 }; tl.fromTo(o, { v: 0 }, { v: 10118, duration: 1.3, ease: 'power3.out', onUpdate: () => { document.getElementById('sum').textContent = Math.round(o.v).toLocaleString('en-GB') } }, ${T(86) + 0.3}) }`)
  readAt.push(T(90))
  fx('whoosh-short', T(86) - 0.1, 0.16)

  // ─── q92–104: every theme ───

  glow(92, 'violet', 0.4)
  const NAMES = ['kova', 'catppuccin', 'nord', 'tokyo', 'rosepine', 'dracula', 'gruvbox', 'solarized', 'forest', 'midnight', 'graphite']
  const img = (theme, scheme) => `<img src="${asset(`${DIR}themes/${theme}-${scheme}.jpg`)}">`
  // A 5 × 5 wall, light and dark by turns; the middle one goes through four before the camera pulls back.
  const order = NAMES.flatMap((n, i) => i % 2 ? [[n, 'dark'], [n, 'light']] : [[n, 'light'], [n, 'dark']]).filter(([n, s]) => !(n === 'kova' && s === 'dark'))
  const wall = Array.from({ length: 25 }, (_, i) => i === 12 ? null : order[(i > 12 ? i - 1 : i) * 5 % order.length])
  const CYCLE = [['nord', 'light'], ['gruvbox', 'dark'], ['rosepine', 'light'], ['kova', 'dark']]
  const w = layer(92, 104, `<div class="wall">${wall.map((t, i) => `<div class="tile t${i}">${t ? img(...t) : CYCLE.map(([n, s], j) => `<span class="cy y${j}">${img(n, s)}</span>`).join('')}</div>`).join('')}</div>`)
  CYCLE.forEach((_, j) => j && js.push(`tl.fromTo('#${w} .y${j}', { clipPath: 'polygon(0% 0%, 0% 0%, -20% 100%, 0% 100%)' }, { clipPath: 'polygon(0% 0%, 120% 0%, 100% 100%, 0% 100%)', duration: ${(BEAT * 0.6).toFixed(3)}, ease: 'power2.inOut' }, ${T(92 + j)})`))
  js.push(
    `tl.fromTo('#${w} .wall', { scale: 4.2, rotation: 0 }, { scale: 4.05, duration: ${T(4).toFixed(3)}, ease: 'none' }, ${T(92)})`,
    `tl.to('#${w} .wall', { scale: 1.16, rotation: -7, duration: ${(BEAT * 2.6).toFixed(3)}, ease: 'expo.inOut' }, ${T(95.6)})`,
    `tl.to('#${w} .wall', { scale: 1.06, rotation: -4, duration: ${T(5.6).toFixed(3)}, ease: 'none' }, ${T(98.2)})`,
  )
  html.push('<div id="veil" class="layer veil"></div>')
  on('#veil', T(97.4), T(104))
  js.push(`tl.fromTo('#veil', { '--v': 0 }, { '--v': 1, duration: 0.5 }, ${T(97.4)})`)
  const th = layer(98, 104, `<div class="hook over"><div>${words('Eleven themes.')}</div><div>${words('Light and dark.')}</div></div>`, 'top')
  js.push(`words('#${th} .w', ${T(98)})`)
  readAt.push(T(100))
  fx('whoosh', T(95.8), 0.18)
  to(`#${w} .wall`, T(104) - 0.35, { opacity: 0, scale: 0.9 }, 0.35, 'power2.in')
  to(`#${th} .hook`, T(104) - 0.3, { opacity: 0, filter: 'blur(12px)' }, 0.3, 'power2.in')

  // ─── q104–124: what it takes ───

  glow(104, 'blue', 0.8)
  const q = layer(104, 108, `<div class="hook"><div>${words('And what does it take')}</div><div>${words('to run all that?')}</div></div>`)
  js.push(`words('#${q} .w', ${T(104) + 0.1})`)
  readAt.push(T(106.5))
  to(`#${q} .hook`, T(108) - 0.22, { opacity: 0, filter: 'blur(12px)', y: -40 }, 0.22, 'power2.in')
  // Memory at rest, one scale from zero. GitLab's bar is as long as the frame is wide; the rest are what they are beside it.
  const RAM = [['kova', 'Kova'], ['forgejo', 'Forgejo'], ['gitea', 'Gitea'], ['gitlab', 'GitLab']].map(([key, name]) => ({ name, mb: bench[key].idleEmpty.memMB, version: bench[key].version.replace(/\+.*/, '') }))
  const FULL = 1450
  const most = Math.max(...RAM.map(r => r.mb))
  const chart = layer(108, 116, `<div class="ram"><h3>${words('Memory at rest')}</h3>${RAM.map((r, i) => `<div class="r r${i} ${i ? '' : 'us'}"><span class="n">${r.name}</span><i style="width:${(r.mb / most * FULL).toFixed(1)}px"></i><span class="v">${Math.round(r.mb).toLocaleString('en-GB')} MB</span></div>`).join('')}<small>${esc(`One machine, freshly started, each in its own container, December 2026: ${RAM.map(r => `${r.name} ${r.version}`).join(', ')}. Measured by scripts/bench in the repository.`)}</small></div>`)
  js.push(`words('#${chart} h3 .w', ${T(108)})`)
  RAM.forEach((r, i) => {
    const at = T(108.5 + i)
    const d = i === 3 ? 1.1 : 0.35
    js.push(`tl.fromTo('#${chart} .r${i}', { opacity: 0, x: -30 }, { opacity: 1, x: 0, duration: 0.35, ease: 'expo.out' }, ${at})`, `tl.fromTo('#${chart} .r${i} i', { scaleX: 0 }, { scaleX: 1, duration: ${d}, ease: '${i === 3 ? 'power2.inOut' : 'expo.out'}' }, ${at})`)
    if (i === 3)
      js.push(`tl.fromTo('#${chart} .r3 .v', { opacity: 0 }, { opacity: 1, duration: 0.25 }, ${at + 0.95})`)
    fx('pop', at, 0.14)
  })
  js.push(`tl.fromTo('#${chart} small', { opacity: 0 }, { opacity: 1, duration: 0.5 }, ${T(108.5)})`)
  readAt.push(T(114.5))
  to(`#${chart} .ram`, T(116) - 0.25, { opacity: 0, filter: 'blur(12px)' }, 0.25, 'power2.in')
  const pf = layer(116, 120, `<div class="hook"><div>${words('One Node process.')}</div><div>${words('One SQLite file.')}</div></div>`)
  js.push(`words('#${pf} div div:nth-child(1) .w', ${T(116)})`, `words('#${pf} div div:nth-child(2) .w', ${T(117.5)})`)
  readAt.push(T(119))
  to(`#${pf} .hook`, T(120) - 0.2, { opacity: 0, filter: 'blur(12px)' }, 0.2, 'power2.in')
  const UP = 'docker compose up -d'
  const up = layer(120, 124, `<div class="up"><span class="d">$</span> ${[...UP].map(ch => `<s>${ch === ' ' ? '&nbsp;' : ch}</s>`).join('')}<i class="caret"></i></div>`)
  js.push(`tl.fromTo('#${up} s', { display: 'none' }, { display: 'inline', duration: 0.01, stagger: ${(T(2.4) / UP.length).toFixed(4)} }, ${T(120) + 0.1})`)
  js.push(`tl.to('#${up} .up', { scale: 1.5, opacity: 0, filter: 'blur(16px)', duration: 0.22, ease: 'power2.in' }, ${T(124) - 0.22})`)
  readAt.push(T(123.2))
  fx('typing', T(120) + 0.1, 0.35)
  fx('whoosh-cinematic', T(122), 0.2)

  // ─── q124–140: every screen ───

  /** A device's part of a recording (2880 × 1500 px) in a frame w wide. */
  const device = (clip, key, a, b, w, cls, rate = 1, after = 0) => {
    const at = crops[clip][key]
    const s = w / at.w
    const file = takes.clips.find(t => t.name === clip).file
    return `<div class="frame ${cls}"><div class="dev" style="width:${w}px;height:${Math.round(at.h * s)}px"><div class="crop" style="width:2880px;height:1500px;transform:translate(${(-at.x * s).toFixed(2)}px,${(-at.y * s).toFixed(2)}px) scale(${s.toFixed(5)})"><video id="${id('v')}" src="${asset(file)}" data-start="${T(a)}" data-duration="${(T(b) - T(a)).toFixed(3)}" data-media-start="${after}" data-playback-rate="${rate}" muted playsinline></video></div></div></div>`
  }
  const d = layer(124, 132, `<div class="trio">${box(130, 236, device('devices', 'desk', 124, 132, 1130, 'desk', 1.2, 0.4))}${box(1090, 356, device('devices', 'tab', 124, 132, 470, 'tab', 1.2, 0.4))}${box(1490, 436, device('devices', 'phone', 124, 132, 280, 'phone', 1.2, 0.4))}</div>`)
  ;[1, 2, 3].forEach(i => js.push(`tl.fromTo('#${d} .at:nth-child(${i})', { y: 700, rotation: ${[0, -5, 7, 10][i]} }, { y: 0, rotation: 0, duration: 0.8, ease: 'expo.out' }, ${T(124) + (i - 1) * 0.1})`))
  js.push(`tl.fromTo('#${d} .trio', { scale: 1 }, { scale: 1.05, duration: ${T(8).toFixed(3)}, ease: 'none' }, ${T(124)})`)
  say(124, 132, 'Every screen.', 'The same Kova, the same board.', 'head')
  to(`#${d} .trio`, T(132) - 0.25, { x: -1700, filter: 'blur(12px)' }, 0.25, 'power2.in')
  flash(124, 0.45, 0.45)
  fx('impact-bass-1', T(124), 0.6)

  glow(132, 'teal', 0.4)
  const ph = layer(132, 140, `<div class="fan">${['p1', 'p0', 'p2', 'p3'].map((key, i) => box(170 + i * 408, 250 + [70, 0, 0, 70][i], device('phones', key, 132, 140, 352, 'phone big', 1.2, 0.3))).join('')}</div>`)
  ;[1, 2, 3, 4].forEach(i => js.push(`tl.fromTo('#${ph} .at:nth-child(${i})', { x: 1500, transformPerspective: 1800, rotationY: -40 }, { x: 0, rotationY: ${[0, 16, 5, -5, -16][i]}, duration: 0.75, ease: 'expo.out' }, ${T(132) - 0.05 + (i - 1) * 0.07})`, `tl.to('#${ph} .at:nth-child(${i})', { rotationY: ${[0, 9, 3, -3, -9][i]}, y: -26, duration: ${T(6).toFixed(3)}, ease: 'none' }, ${T(134)})`))
  say(132, 140, 'Review from the train.', 'All of Kova fits a phone.', 'head')
  to(`#${ph} .fan`, T(140) - 0.25, { y: 900, filter: 'blur(12px)' }, 0.25, 'power2.in')
  fx('whoosh', T(132) - 0.15, 0.18)

  // ─── q140–156: the rest of it ───

  glow(140, 'blue', 0.4)
  const PAGES = ['home', 'file', 'wiki', 'profile', 'commits', 'issue', 'diff', 'time', 'org', 'blame', 'releases', 'admin', 'search', 'issues', 'pull', 'code', 'settings', 'commit', 'board', 'migrate', 'run']
  const row = (n, cls) => `<div class="lane ${cls}">${[...PAGES.slice(n * 7, n * 7 + 7), ...PAGES.slice(n * 7, n * 7 + 3)].map(name => `<img src="${asset(`${DIR}pages/${name}.jpg`)}">`).join('')}</div>`
  const lanes = layer(140, 156, `<div class="lanes">${[0, 1, 2].map(n => row(n, `l${n}`)).join('')}</div>`)
  ;[0, 1, 2].forEach(n => js.push(`tl.fromTo('#${lanes} .l${n}', { x: ${n % 2 ? -1500 : -200} }, { x: ${n % 2 ? -200 : -1500}, duration: ${T(16).toFixed(3)}, ease: 'none' }, ${T(140)})`))
  js.push(`tl.fromTo('#${lanes} .lanes', { transformPerspective: 2400, rotationX: 22, rotationZ: -9, scale: 1.7, opacity: 0 }, { rotationX: 14, rotationZ: -6, scale: 1.42, opacity: 1, duration: 1, ease: 'expo.out' }, ${T(140)})`)
  const REST = ['Wiki', 'Releases', 'Forks', 'Milestones', 'Code search', 'Blame', 'Snippets', 'Git LFS', 'Webhooks', 'Mirrors', 'Subgroups', 'Teams', 'Code owners', 'Passkeys', 'Signed commits', 'REST API', 'MCP server']
  const rest = layer(140, 156, `<div class="rest"><p>${words('And the rest of a forge:')}</p><div>${REST.map((r, i) => `<span class="x x${i}">${esc(r)}</span>`).join(' ')}</div></div>`, 'top')
  js.push(`tl.fromTo('#${rest} .rest', { '--v': 0.15 }, { '--v': 1, duration: ${T(2).toFixed(3)}, ease: 'power1.inOut' }, ${T(140)})`, `words('#${rest} p .w', ${T(140) + 0.1})`)
  REST.forEach((_, i) => js.push(`tl.fromTo('#${rest} .x${i}', { opacity: 0, scale: 1.25, color: '#ff8a3d', filter: 'blur(8px)' }, { opacity: 1, scale: 1, filter: 'blur(0px)', duration: 0.22, ease: 'expo.out' }, ${T(141 + i * 0.75)})`, `tl.to('#${rest} .x${i}', { color: '#ffffff', duration: 0.4 }, ${T(141 + i * 0.75) + 0.3})`))
  readAt.push(T(154.5))
  to(`#${lanes} .lanes`, T(156) - 0.3, { opacity: 0 }, 0.3, 'power2.in')
  to(`#${rest} .rest`, T(156) - 0.3, { opacity: 0, scale: 1.1, filter: 'blur(14px)' }, 0.28, 'power2.in')

  // ─── q156–: the mark, and where to find it ───

  const e = layer(156, END / BEAT, `<div class="sign">${MARK}</div><div class="kova"><div class="name">${[...'Kova'].map(ch => `<span class="c">${ch}</span>`).join('')}</div><div class="what">${words('The self-hosted git forge people enjoy using.')}</div><div class="where"><span>kova.tilenpirih.com</span><span>github.com/tilenpirih/kova</span></div></div>`)
  js.push(
    `tl.fromTo('#${e} .sign', { scale: 0.7, opacity: 0 }, { scale: 1, opacity: 1, duration: 0.6, ease: 'expo.out' }, ${T(156)})`,
    `tl.fromTo('#${e} path', { strokeDashoffset: 1 }, { strokeDashoffset: 0, duration: 0.5, ease: 'power2.out', stagger: 0.1 }, ${T(156) + 0.05})`,
    `tl.fromTo('#${e} circle', { y: -46, scale: 0, transformOrigin: '50% 50%' }, { y: 0, scale: 1, duration: 0.7, ease: 'bounce.out' }, ${T(156) + 0.3})`,
    `tl.fromTo('#${e} .c', { opacity: 0, y: 40, filter: 'blur(10px)' }, { opacity: 1, y: 0, filter: 'blur(0px)', duration: 0.4, ease: 'expo.out', stagger: 0.05 }, ${T(156) + 0.2})`,
    `words('#${e} .what .w', ${T(156) + 0.7})`,
    `tl.fromTo('#${e} .where span', { opacity: 0, y: 16 }, { opacity: 1, y: 0, duration: 0.45, ease: 'expo.out', stagger: 0.12 }, ${T(156) + 1.35})`,
  )
  readAt.push(T(156) + 2.4)
  fx('impact-bass-2', T(156) - 0.12, 0.5)

  css.push(`
#ground { position: absolute; inset: 0; overflow: hidden; background: radial-gradient(120% 90% at 50% 0%, #111b38 0%, #080c18 68%); }
#ground .g { position: absolute; inset: -300px; opacity: 0; }
#ground .g.blue { opacity: 1; }
#ground .blue { background: radial-gradient(700px 620px at 620px 420px, rgba(47,107,219,.5), transparent), radial-gradient(760px 700px at 2060px 1300px, rgba(47,107,219,.42), transparent); }
#ground .violet { background: radial-gradient(760px 640px at 700px 380px, rgba(118,86,240,.46), transparent), radial-gradient(760px 700px at 2000px 1300px, rgba(47,107,219,.4), transparent); }
#ground .warm { background: radial-gradient(760px 640px at 640px 480px, rgba(255,122,48,.3), transparent), radial-gradient(760px 700px at 2060px 1260px, rgba(47,107,219,.42), transparent); }
#ground .teal { background: radial-gradient(760px 640px at 1900px 460px, rgba(20,160,170,.4), transparent), radial-gradient(760px 700px at 620px 1300px, rgba(47,107,219,.42), transparent); }
#ground::after { content: ''; position: absolute; inset: 0; background: radial-gradient(rgba(255,255,255,.05) 1px, transparent 1.5px) 0 0 / 28px 28px; }

#dot { position: absolute; left: 0; top: 0; z-index: 8; width: ${DOT}px; height: ${DOT}px; border-radius: 50%; background: var(--spark); box-shadow: 0 0 28px rgba(255,138,61,.75); visibility: hidden; }

.layer.top { z-index: 6; }
.hook { position: absolute; inset: 0; display: flex; flex-direction: column; justify-content: center; align-items: center; text-align: center; font-size: 124px; font-weight: 900; letter-spacing: -.045em; line-height: 1.06; }
.hook.over { text-shadow: 0 6px 50px rgba(0,0,0,.75); }
.home { position: absolute; right: ${1920 - HOME.x + 24}px; top: 430px; white-space: nowrap; font-size: 172px; font-weight: 900; letter-spacing: -.05em; line-height: 1.1; }

.said { position: absolute; left: ${LEFT}px; top: 300px; width: 500px; }
.said h2, .claim h2 { margin: 0; font-size: 118px; font-weight: 900; letter-spacing: -.05em; line-height: 1; }
.said p, .claim p { margin: 26px 0 0; font-size: 42px; font-weight: 600; letter-spacing: -.015em; line-height: 1.25; color: #c8d3e6; }
.win { background: #11131c; box-shadow: 0 60px 140px -30px rgba(0,0,0,.8), 0 0 0 1px rgba(255,255,255,.14); }
.view { background: #11131c; }
.chrome { background: #1a1e2b; border-bottom-color: #2a3042; }
.chrome i { background: #3a4156 !important; }
.chrome .url { background: #10131d; color: #aeb9d0; }
.cuts { position: relative; width: ${VW}px; height: ${VH}px; }
.cuts > div { position: absolute; inset: 0; visibility: hidden; }

.term { border-radius: 16px; overflow: hidden; background: #0c0f18; box-shadow: 0 60px 140px -30px rgba(0,0,0,.8), 0 0 0 1px rgba(255,255,255,.14); }
.term .bar { height: 44px; display: flex; align-items: center; gap: 8px; padding: 0 16px; background: #1a1e2b; color: #8e9ab4; font-size: 17px; }
.term .bar i { width: 12px; height: 12px; border-radius: 50%; background: #3a4156; } .term .bar span { margin: 0 auto; transform: translateX(-26px); }
.term pre { margin: 0; padding: 34px 38px; font-family: 'JetBrains Mono', monospace; font-weight: 500; font-size: 24px; line-height: 1.62; white-space: pre-wrap; word-break: break-all; color: #aab4c8; }
.term .cmd { color: #fff; } .term .cmd b { color: #7aa7ff; font-weight: 700; } .term .cmd i { color: #ff8a3d; font-style: normal; } .term s { text-decoration: none; }
.term .out { margin: 6px 0 30px; }
.term u { text-decoration: none; color: #fff; background: linear-gradient(rgba(47,107,219,.75), rgba(47,107,219,.75)) no-repeat 0 0 / 0% 100%; border-radius: 6px; }

.rail { position: absolute; left: 0; top: 0; width: 1920px; height: 1080px; }
.rail .track, .rail .fill { position: absolute; left: ${LEFT}px; top: ${RAIL - 2}px; width: ${RIGHT - LEFT}px; height: 4px; border-radius: 2px; background: rgba(255,255,255,.16); transform-origin: 0 50%; }
.rail .fill { background: linear-gradient(90deg, rgba(255,138,61,.3), #ff8a3d); }
.rail .knob { position: absolute; top: ${RAIL - 9}px; width: 18px; height: 18px; margin-left: -9px; border-radius: 50%; background: #2a3348; box-shadow: 0 0 0 4px #0a0f1e; }
.rail .stop { position: absolute; top: ${RAIL + 28}px; width: 200px; margin-left: -100px; text-align: center; font-size: 28px; font-weight: 700; color: #c8d3e6; }
.rail .stop.s0 { margin-left: -24px; text-align: left; transform-origin: 0 50%; } .rail .stop.s6 { margin-left: -176px; text-align: right; transform-origin: 100% 50%; }

.sign { position: absolute; left: ${MX}px; top: ${MY}px; width: ${TILE}px; height: ${TILE}px; filter: drop-shadow(0 30px 70px rgba(47,107,219,.55)); }
.sign svg { width: 100%; height: 100%; overflow: visible; }
.kova { position: absolute; left: 0; right: 0; top: ${MY + TILE + 46}px; text-align: center; }
.kova .name { font-size: 190px; font-weight: 900; letter-spacing: -.05em; line-height: 1; } .kova .c { display: inline-block; }
.kova .what { margin-top: 20px; font-size: 50px; font-weight: 600; letter-spacing: -.015em; color: #c8d3e6; }
.where { margin-top: 40px; display: flex; justify-content: center; gap: 22px; }
.where span { padding: 14px 32px; border-radius: 999px; font-size: 32px; font-weight: 700; border: 2px solid rgba(255,255,255,.2); background: rgba(255,255,255,.06); }

.claim { z-index: 6; }
.claim h2 { font-size: 104px; }
.claim.left { inset: auto auto 74px 110px; width: 1300px; } .claim.right { inset: 300px 90px auto 1380px; } .claim.right h2 { font-size: 88px; } .claim.right p { font-size: 38px; }
.claim.low.right { inset: auto 100px 74px auto; width: 1100px; text-align: right; } .claim.low.right h2 { font-size: 104px; }
.claim.low h2, .claim.low p { text-shadow: 0 4px 40px rgba(4,6,12,.95), 0 0 90px rgba(4,6,12,.9); }
.claim.low p { margin-top: 14px; color: #dfe6f4; }
.claim.head { inset: 52px 0 auto 0; text-align: center; } .claim.head h2 { font-size: 92px; } .claim.head p { margin-top: 12px; font-size: 38px; }
.keys { position: absolute; right: 110px; bottom: 250px; z-index: 7; display: flex; gap: 26px; }
.keys kbd { display: grid; place-items: center; height: 190px; min-width: 190px; padding: 0 44px; border-radius: 34px; background: linear-gradient(#fff, #e3e8f2); color: #10131d; font-family: Inter, sans-serif; font-weight: 800; font-size: 78px; letter-spacing: -.03em; box-shadow: 0 18px 0 #aab4c8, 0 40px 70px rgba(0,0,0,.6); }
.shade { z-index: 5; background: linear-gradient(transparent 52%, rgba(4,6,12,.55) 74%, rgba(4,6,12,.94)); }
.iso { position: absolute; left: 150px; top: 60px; }
.sum { position: absolute; left: ${LEFT}px; top: 360px; } .sum small { display: block; width: 480px; font-size: 42px; font-weight: 600; line-height: 1.25; color: #c8d3e6; } .sum b { display: block; margin-top: 22px; font-size: 158px; font-weight: 900; letter-spacing: -.055em; line-height: 1; font-variant-numeric: tabular-nums; }

.wall { position: absolute; left: 50%; top: 50%; width: 2300px; height: 1210px; margin: -605px 0 0 -1150px; display: grid; grid-template-columns: repeat(5, 1fr); grid-template-rows: repeat(5, 1fr); gap: 14px; }
.tile { position: relative; overflow: hidden; border-radius: 8px; } .tile img { display: block; width: 100%; height: 100%; object-fit: cover; object-position: 0 0; } .tile .cy { position: absolute; inset: 0; }
.veil { z-index: 4; --v: 0; } .veil::after { content: ''; position: absolute; inset: 0; opacity: var(--v); background: radial-gradient(closest-side at 50% 50%, rgba(4,6,12,.88), rgba(4,6,12,.5) 60%, rgba(4,6,12,.25)); }

.ram { position: absolute; left: ${LEFT}px; top: 150px; width: 1720px; }
.ram h3 { margin: 0 0 54px; font-size: 84px; font-weight: 900; letter-spacing: -.045em; }
.ram .r { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 22px; margin-bottom: 20px; }
.ram .n { flex: 0 0 100%; font-size: 38px; font-weight: 700; color: #c8d3e6; } .ram .v { font-size: 46px; font-weight: 800; letter-spacing: -.02em; font-variant-numeric: tabular-nums; color: #dfe6f4; }
.ram .r i { height: 44px; border-radius: 0 6px 6px 0; background: #7d8aa5; transform-origin: 0 50%; }
.ram .us .n { color: #fff; font-size: 46px; font-weight: 900; } .ram .us .v { color: var(--spark); font-size: 64px; font-weight: 900; } .ram .us i { background: var(--spark); }
.ram small { display: block; margin-top: 44px; font-size: 26px; line-height: 1.4; color: #93a0ba; }
.up { position: absolute; inset: 0; display: flex; align-items: center; justify-content: center; white-space: pre; font-family: 'JetBrains Mono', monospace; font-weight: 700; font-size: 118px; line-height: 1; letter-spacing: -.05em; } .up .d { color: var(--spark); margin-right: 40px; } .up s { text-decoration: none; } .up .caret { width: 58px; height: 118px; margin-left: 14px; background: #fff; }

.frame.phone.big { padding: 13px; border-radius: 54px; } .frame.phone.big .dev { border-radius: 42px; }
.dev { background: #11131c; } .crop { width: auto; }
.lanes { position: absolute; inset: -120px -300px; display: flex; flex-direction: column; justify-content: center; gap: 26px; }
.lane { display: flex; gap: 26px; } .lane img { width: 520px; height: 271px; border-radius: 10px; flex: none; box-shadow: 0 0 0 1px rgba(255,255,255,.12); }
.rest { position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; text-align: center; }
.rest::before { content: ''; position: absolute; inset: 0; z-index: -1; opacity: var(--v); background: radial-gradient(closest-side at 50% 50%, rgba(4,6,12,.86), rgba(4,6,12,.72) 62%, rgba(4,6,12,.2)); }
.rest p { margin: 0 0 30px; font-size: 44px; font-weight: 600; color: #c8d3e6; } .rest div { width: 1560px; font-size: 98px; font-weight: 900; letter-spacing: -.045em; line-height: 1.16; } .rest .x { display: inline-block; margin: 0 .16em; }
`)
}
