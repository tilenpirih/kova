// The trailer: a minute cut to its track's beat (sound.mjs's 'trailer'), from the clips tour.mjs recorded. Words roll
// over the quiet intro, the mark lands on the drop, a feature every two beats, statements over the breakdown, a wall
// of screens on the build, a picture a beat in the finale, the end card on the last downbeat. HyperFrames composes and
// renders it, as pretty.mjs does the tour.
//   node scripts/demo-video/trailer.mjs                   → .work/out/kova-trailer.mp4 (4K, 60 fps)
//   node scripts/demo-video/trailer.mjs snapshot --at 17  → any other hyperframes command, on the same project
import { copyFileSync, linkSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { basename } from 'node:path'
import { CLI, hyperframes, installCli, track } from './sound.mjs'

installCli()
const SFX = `${CLI}node_modules/hyperframes/dist/skills/media-use/audio/assets/sfx/`
const sfxLength = JSON.parse(readFileSync(`${SFX}manifest.json`, 'utf8'))
const DIR = new URL('.', import.meta.url).pathname
const OUT = `${DIR}.work/out/`
const HF = `${DIR}.work/trailer/`
const VIDEO = `${OUT}kova-trailer.mp4`

// The track's beat grid, fitted to the beats hyperframes audio found in it (11 ms off at the median): beat n at
// T0 + n·P, bar k's downbeat at beat 1 + 4k. Its shape, by bar: an intro without bass to 7, the bass in at 7, the drop
// at 8, a breakdown from 18 (no bass from 19), the bass back at 27, full again at 28.
const P = 60 / 123.984
const T0 = 0.487
const beat = n => +(T0 + n * P).toFixed(3)
const bar = k => 1 + 4 * k
const END = beat(bar(30)) + 4.4

const timeline = JSON.parse(readFileSync(`${OUT}timeline.json`, 'utf8'))
let clipAt = 0
for (const clip of timeline.clips) {
  clip.at = clipAt
  clipAt += clip.duration
}
/** Where a moment is in a clip: `after` s after its caption starting with `cap` (else its start). */
function moment(name, cap, after = 0) {
  const clip = timeline.clips.find(c => c.name === name)
  const c = cap ? timeline.captions.find(c => c.text.startsWith(cap) && c.t >= clip?.at && c.t < clip.at + clip.duration) : clip && { t: clip.at }
  if (!c)
    throw new Error(`no ${cap ? `caption "${cap}" in ` : ''}clip ${name}`)
  return { clip, t: c.t - clip.at + after }
}

// A framing of the page (1440 × 750 CSS px): [x, y] at the centre of the frame, zoom 1 = the page just covering it.
const COVER = 1080 / 750
function frame([x = 720, y = 375, zoom = 1] = []) {
  const s = COVER * zoom
  return { x: +Math.min(0, Math.max(1920 - 1440 * s, 960 - x * s)).toFixed(1), y: +Math.min(0, Math.max(1080 - 750 * s, 540 - y * s)).toFixed(1), scale: +s.toFixed(4) }
}

const esc = s => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c])
const words = s => s.split(' ').map(w => `<span class="w">${esc(w)}</span>`).join(' ')
const LOGO = readFileSync(new URL('../../docs/kova.svg', import.meta.url), 'utf8')
const html = []
const js = []
const sfx = []
const files = new Set()
let n = 0
const fx = (name, at, volume = 0.3) => sfx.push({ name, at, volume })

// ─── what the film is made of ───

/** A video element playing a clip from `m` at `rate`, timed from t0 to t1. */
function video(m, t0, t1, rate) {
  files.add(m.clip.file)
  if (m.t + (t1 - t0) * rate > m.clip.duration + 0.01)
    console.warn(`${m.clip.name}: runs past its end at ${m.t.toFixed(1)} s`)
  return `<video id="v${n++}" src="clips/${basename(m.clip.file)}" data-start="${t0}" data-duration="${(t1 - t0).toFixed(3)}" data-media-start="${m.t.toFixed(3)}" data-playback-rate="${rate}" muted playsinline></video>`
}

let last = null // the shot before, for a whip to throw out
/**
 * A clip full frame from beat a to b, the camera from one framing to another. `into`: how it comes in: cut (lands a
 * touch large and settles), whip (thrown in from the side the last one left by), blur (a soft swap), none.
 */
function shot(a, b, { clip, cap, after = 0, rate = 1.25, from, to = from, ease = 'power1.inOut', into = 'cut', dir = 1, look = '', flash = 0 }) {
  const [t0, t1] = [beat(a), beat(b)]
  const id = `s${n++}`
  html.push(`<div id="${id}" class="shot ${look}"><div class="cam">${video(moment(clip, cap, after), t0, t1, rate)}</div></div>`)
  js.push(`on('#${id}', ${t0}, ${t1})`, `tl.fromTo('#${id} .cam', ${JSON.stringify(frame(from))}, { ...${JSON.stringify(frame(to))}, duration: ${(t1 - t0).toFixed(3)}, ease: '${ease}' }, ${t0})`)
  if (into === 'cut')
    js.push(`tl.fromTo('#${id}', { scale: 1.07 }, { scale: 1, duration: 0.35, ease: 'expo.out' }, ${t0})`)
  if (into === 'whip') {
    // Out in the last 0.12 s of the one before, in over 0.16 s: one smear across the cut.
    if (last)
      js.push(`tl.fromTo('#${last}', { x: 0, filter: 'blur(0px)' }, { x: ${-300 * dir}, filter: 'blur(18px)', duration: 0.12, ease: 'power3.in', immediateRender: false }, ${(t0 - 0.12).toFixed(3)})`)
    js.push(`tl.fromTo('#${id}', { x: ${300 * dir}, filter: 'blur(18px)' }, { x: 0, filter: 'blur(0px)', duration: 0.16, ease: 'power3.out' }, ${t0})`)
    fx('whoosh-short', t0 - 0.15, 0.2)
  }
  if (into === 'blur')
    js.push(`tl.fromTo('#${id}', { opacity: 0, filter: 'blur(10px)' }, { opacity: 1, filter: 'blur(0px)', duration: 0.25, ease: 'power2.out' }, ${t0})`)
  if (flash)
    js.push(`flash(${flash}, 0.3, ${t0})`)
  last = id
  return id
}

/** A feature's name over the shot it names: words blurring in on its beat, gone just before the next. */
function label(a, b, text, sub = '') {
  const id = `l${n++}`
  html.push(`<div id="${id}" class="label"><div class="t">${words(text)}</div>${sub ? `<div class="sub">${esc(sub)}</div>` : ''}</div>`)
  js.push(`on('#${id}', ${beat(a)}, ${beat(b)})`, `words('#${id} .w', ${beat(a) + 0.04})`, `tl.fromTo('#${id} .sub', { opacity: 0 }, { opacity: 1, duration: 0.2 }, ${beat(a) + 0.25})`)
}

/** Big type from beat a to b; each [beat, text] part appears on its beat, word by word. */
function type(a, b, parts, cls = '') {
  const id = `t${n++}`
  html.push(`<div id="${id}" class="type ${cls}">${parts.map(([, text], i) => `<div class="line p${i}">${text}</div>`).join('')}</div>`)
  js.push(`on('#${id}', ${beat(a)}, ${beat(b)})`)
  parts.forEach(([at], i) => js.push(`words('#${id} .p${i} .w', ${beat(at) - 0.04})`))
  return id
}

// ─── the film, by bar ───

// Bars 0–3, the intro: "Your ___." a word every two beats, over what the word means, blurred behind it.
const ROLL = [
  ['code', 'code', 'Highlighted code', 0.5, [700, 380, 1.15]],
  ['history', 'commits', 'The history', 0.5, [720, 360, 1.15]],
  ['issues', 'issues', 'Issues: labels', 0.5, [720, 360, 1.15]],
  ['boards', 'board', 'Drag a card', 0.8, [720, 380, 1.15]],
  ['reviews', 'review', 'The + in the gutter', 1, [760, 380, 1.15]],
  ['wiki', 'wiki', 'The wiki', 1, [720, 380, 1.15]],
  ['hours', 'time-report', 'The report', 1, [720, 380, 1.15]],
  ['team', 'org', 'Acme Studio is an organization', 0.5, [720, 380, 1.15]],
]
ROLL.forEach(([, clip, cap, after, f], i) => {
  const [z0, z1] = [[...f.slice(0, 2), f[2]], [...f.slice(0, 2), f[2] * 1.08]]
  shot(bar(0) + 2 * i, bar(0) + 2 * i + 2, { clip, cap, after, rate: 1, from: z0, to: z1, into: i ? 'none' : 'blur', look: 'plate' })
})
html.push(`<div id="roll" class="type"><div class="line big"><span class="w">Your</span> <span class="slot"><span class="strip">${ROLL.map(([w]) => `<b>${w}.</b>`).join('')}</span></span></div></div>`)
js.push(`on('#roll', ${beat(0)}, ${beat(bar(4))})`, `words('#roll .line > .w', ${beat(0)})`, `tl.fromTo('#roll .slot', { opacity: 0 }, { opacity: 1, duration: 0.13 }, ${beat(bar(0)) - 0.04})`)
ROLL.forEach((_, i) => i && js.push(`tl.fromTo('#roll .strip', { yPercent: ${-100 * (i - 1) / ROLL.length} }, { yPercent: ${-100 * i / ROLL.length}, duration: 0.14, ease: 'power3.out', immediateRender: false }, ${beat(bar(0) + 2 * i) - 0.05})`))

// Bars 4–5: on the bar, then two beats later.
shot(bar(4), bar(6), { clip: 'terminal', cap: 'The same repositories', after: 1, rate: 1, from: [720, 375, 1.1], to: [720, 375, 1.22], into: 'none', look: 'plate' })
type(bar(4), bar(6), [[bar(4), words('On your')], [bar(4) + 2, `${words('own')} <span class="w accent">server.</span>`]], 'big')

// Bars 6–7: the claim, then the bass comes in under a flicker of everything, half a beat each.
shot(bar(6), bar(7), { clip: 'org-board', cap: 'The organization', after: 1, rate: 1, from: [720, 375, 1.05], to: [720, 375, 1.15], into: 'none', look: 'plate' })
const FLICKER = [['code', 'Blame', 1], ['board', 'Drag a card', 2], ['review', 'Files changed', 1], ['settings', 'Eleven themes', 2], ['pull', 'Its checks', 1], ['wiki', 'The wiki', 2], ['time', 'Stop it', 1], ['phone', '', 2]]
FLICKER.forEach(([clip, cap, after], i) => shot(bar(7) + i / 2, bar(7) + i / 2 + 0.5, { clip, cap, after, rate: 1, from: [720, 375, 1.2], into: 'none', look: i % 2 ? 'tint' : '' }))
type(bar(6), bar(8), [[bar(6), words('One lightweight forge')], [bar(7), words('for all of it.')]], 'mid')
fx('glitch-3', beat(bar(7)), 0.25)

// Bar 8, the drop: the mark draws itself on the hit, the frame shakes, the name and what it is follow.
html.push(`<div id="drop" class="logo"><div class="ring"></div>${LOGO.replace('<svg ', '<svg class="mark" ')}<div class="name">${[...'Kova'].map(c => `<span class="c">${c}</span>`).join('')}</div><div class="what">${words('a self-hosted git forge')}</div></div>`)
const hit = beat(bar(8))
js.push(`on('#drop', ${hit}, ${beat(bar(9))})`, `tl.fromTo('#drop .mark', { scale: 1.35 }, { scale: 1, duration: 0.6, ease: 'expo.out' }, ${hit})`, `tl.fromTo('#drop .mark path', { strokeDashoffset: 60 }, { strokeDashoffset: 0, duration: 0.35, ease: 'power3.out', stagger: 0.08 }, ${hit})`, `tl.fromTo('#drop .mark circle', { scale: 0, transformOrigin: '50% 50%' }, { scale: 1, duration: 0.4, ease: 'back.out(3)' }, ${hit + 0.25})`, `tl.fromTo('#drop .ring', { scale: 0.4, opacity: 0.9 }, { scale: 3.2, opacity: 0, duration: 0.7, ease: 'expo.out' }, ${hit})`, `flash(0.95, 0.45, ${hit})`, `shake(${hit}, 14)`, `tl.fromTo('#drop .c', { opacity: 0, y: 40, filter: 'blur(8px)' }, { opacity: 1, y: 0, filter: 'blur(0px)', duration: 0.3, ease: 'expo.out', stagger: 0.06 }, ${beat(bar(8) + 1)})`, `words('#drop .what .w', ${beat(bar(8) + 2)})`,
  // Through the mark into the montage.
  `tl.fromTo('#drop', { scale: 1, opacity: 1 }, { scale: 5, opacity: 0, duration: 0.22, ease: 'power3.in', immediateRender: false }, ${beat(bar(9)) - 0.22})`)
fx('impact-bass-1', hit, 0.8)
fx('riser', hit - 10.03, 0.3)

// Bars 9–17: a feature every two beats, its name on it. On the bar a cut, between bars a whip.
const MONTAGE = [
  ['Browse code', 'every file, highlighted', 'code', 'The tree holds', 0.6, [520, 360, 1.25], [620, 360, 1.35]],
  ['Jump anywhere', 'Ctrl+K', 'code', 'Ctrl+K', 1.2, [720, 260, 1.5]],
  ['Blame and history', '', 'code', 'Blame', 1, [800, 380, 1.3], [700, 380, 1.4]],
  ['Every commit', 'its files and its diff', 'commits', 'A commit', 0.6, [760, 380, 1.3]],
  ['Releases', 'notes and downloads', 'refs', 'Releases', 1, [720, 360, 1.3]],
  ['Issues', 'markdown, labels, milestones', 'new-issue', 'Markdown with a toolbar', 1.5, [720, 360, 1.4]],
  ['Kanban boards', 'drag and drop', 'board', 'Drag a card', 0.6, [720, 400, 1.2], [760, 400, 1.32]],
  ['Across repositories', '', 'org-board', 'The organization', 0.5, [720, 380, 1.15]],
  ['Pull requests', 'checks and protected branches', 'pull', 'Pull requests:', 0.3, [560, 290, 1.6], [600, 290, 1.7]],
  ['Review line by line', '', 'review', 'Files changed', 0.6, [800, 360, 1.3], [880, 360, 1.45]],
  ['Suggested changes', 'applied in one click', 'review', 'The suggestion shows', 0.4, [760, 360, 1.5]],
  ['Merge, squash, rebase', '', 'review', 'Merge, squash', 0.5, [560, 560, 1.6], [580, 560, 1.75]],
  ['Edit in the browser', '', 'edit', 'Small changes', 1.8, [380, 330, 1.8], [420, 330, 1.95]],
  ['Eleven themes', 'light and dark', 'settings', 'Light, dark', 0.6, [720, 375, 1.1]],
  ['Plain git', 'over HTTP and SSH', 'terminal', '…and commits', 0.3, [620, 330, 1.35]],
  ['Time tracking', 'a stopwatch on every issue', 'time', 'Bob, a developer', 0.8, [1120, 600, 1.8], [1150, 600, 1.95]],
  ['Reports and invoices', '', 'time-report', 'This week', 0.6, [720, 380, 1.25]],
  ['Webhooks', 'to CI, Slack and Discord', 'chat', '', 2, [720, 380, 1.2]],
]
MONTAGE.forEach(([name, sub, clip, cap, after, from, to], i) => {
  const a = bar(9) + 2 * i
  const onBar = i % 2 === 0
  shot(a, a + 2, { clip, cap, after, rate: 1.5, from, to: to ?? [...from.slice(0, 2), from[2] * 1.06], into: i === 0 ? 'cut' : onBar ? 'cut' : 'whip', dir: i % 4 === 1 ? 1 : -1, flash: onBar ? 0.3 : 0 })
  label(a, a + 2, name, sub)
})

// Bars 18–26, the breakdown: four bars a feature, softly; then what it runs on, a statement every two beats.
shot(bar(18), bar(20), { clip: 'subgroups', cap: 'They nest', after: 0.5, rate: 1, from: [720, 375, 1.1], to: [720, 375, 1.25], into: 'blur', look: 'plate' })
type(bar(18), bar(20), [[bar(18), `<span class="kicker">${words('New in Kova')}</span>`], [bar(18) + 1, words('The most voted requests')], [bar(19), `<span class="dim">${words('from Gitea, GitLab and Forgejo')}</span>`]], 'mid')
const NEW = [
  ['Subgroups', 'organizations inside organizations', 'subgroups', 'Acme\'s members', 0.5, [720, 375, 1.2], [760, 375, 1.35]],
  ['Confidential issues', 'for what not everyone should read', 'confidential', '', 1, [720, 360, 1.25], [740, 360, 1.4]],
  ['Repeating issues', 'every day, week or month', 'issue-menu', 'Repeating issues', 0.3, [900, 375, 1.25], [940, 375, 1.4]],
  ['Snippets', 'files with a history, no repository', 'snippets', '', 1, [720, 375, 1.2], [720, 375, 1.35]],
]
NEW.forEach(([name, sub, clip, cap, after, from, to], i) => {
  const a = bar(20) + 4 * i
  shot(a, a + 4, { clip, cap, after, rate: 1.1, from, to, into: 'blur' })
  label(a, a + 4, name, sub)
})
const RUNS = [['One Node process.', bar(24)], ['One SQLite file.', bar(24) + 2], ['One container', bar(25)], ['to run.', bar(25) + 2]]
type(bar(24), bar(26), RUNS.map(([text, at]) => [at, words(text)]), 'stack')

// Bars 26–27, the build: a wall of everything, the camera pulling back from one screen; it lights a screen a beat as the
// bass comes back, then dives into the one it started from.
const WALL = [['code', 'Highlighted code', 1], ['board', 'Drag a card', 1], ['issues', 'An issue', 1], ['commits', 'A commit', 1], ['settings', 'Eleven themes', 3], ['review', 'Files changed', 2], ['pull', 'Pull requests', 1], ['wiki', 'The wiki', 2], ['time-report', 'The report', 2], ['admin', 'A theme', 2], ['org-board', 'The organization', 2], ['subgroups', 'They nest', 1]]
const [w0, w1, w2] = [beat(bar(26)), beat(bar(27)), beat(bar(28))]
html.push(`<div id="wall"><div class="plane">${WALL.map(([clip, cap, after]) => `<div class="tile">${video(moment(clip, cap, after), w0, w2, 1)}</div>`).join('')}</div></div>`)
// Tile 5 (row 2, column 2), the finale's first picture, is where it starts and ends: the plane turns about its centre,
// 272 px left of the plane's, and 4× covers the frame with it.
const IN = '{ scale: 4, x: 272, rotationX: 0, rotationY: 0, rotationZ: 0 }'
const BACK = '{ scale: 0.92, x: 0, rotationX: 22, rotationY: -24, rotationZ: 4 }'
const TURNED = '{ scale: 1.02, x: 0, rotationX: 14, rotationY: -12, rotationZ: 2 }'
js.push(`on('#wall', ${w0}, ${w2})`, `tl.fromTo('#wall .plane', ${IN}, { ...${BACK}, duration: ${(w1 - w0).toFixed(3)}, ease: 'power3.inOut' }, ${w0})`, `tl.fromTo('#wall .plane', ${BACK}, { ...${TURNED}, duration: ${(w2 - w1 - 0.4).toFixed(3)}, ease: 'none', immediateRender: false }, ${w1})`, `tl.fromTo('#wall .plane', ${TURNED}, { ...${IN}, duration: 0.4, ease: 'power3.in', immediateRender: false }, ${(w2 - 0.4).toFixed(3)})`)
;[3, 10, 0, 7].forEach((tile, i) => js.push(`tl.fromTo('#wall .tile:nth-child(${tile + 1})', { '--lit': 1 }, { '--lit': 0, duration: ${(P * 0.9).toFixed(3)}, ease: 'power2.out', immediateRender: false }, ${beat(bar(27) + i)})`))
fx('whoosh-cinematic', w0, 0.35)
last = null

// Bars 28–29, the finale: a picture a beat, thrown left and right, a flash on each bar.
const FINALE = [['review', 'Files changed', 2, [880, 360, 1.5]], ['board', 'Dropped in the last column', 0.5, [720, 400, 1.3]], ['settings', 'Eleven themes', 3, [720, 375, 1.2]], ['code', 'Its first line', 2, [720, 300, 1.4]], ['phone', '', 4, [720, 375, 1.1]], ['wiki', 'Drop or attach', 2, [720, 380, 1.3]], ['admin', 'A theme from one colour', 1.5, [720, 375, 1.2]], ['time-report', 'This week', 1.5, [720, 380, 1.3]]]
FINALE.forEach(([clip, cap, after, from], i) => shot(bar(28) + i, bar(28) + i + 1, { clip, cap, after, rate: 1.5, from, to: [...from.slice(0, 2), from[2] * 1.08], ease: 'power2.out', into: i % 4 === 0 ? 'cut' : 'whip', dir: i % 2 ? 1 : -1, flash: i % 4 === 0 ? 0.5 : 0 }))

// Bar 30: the end card on the last downbeat; the music stops there.
const end = beat(bar(30))
html.push(`<div id="end" class="logo end"><div class="lockup">${LOGO.replace('<svg ', '<svg class="mark" ')}<div class="name">${[...'Kova'].map(c => `<span class="c">${c}</span>`).join('')}</div></div><div class="what">${words('A lightweight self-hosted git forge, with a UI people enjoy using.')}</div><div class="chips"><span>One container</span><span>One SQLite file</span><span>AGPL-3.0</span></div></div>`)
js.push(`on('#end', ${end}, ${END})`, `tl.fromTo('#end .mark', { scale: 1.3 }, { scale: 1, duration: 0.7, ease: 'expo.out' }, ${end})`, `tl.fromTo('#end .mark path', { strokeDashoffset: 60 }, { strokeDashoffset: 0, duration: 0.35, ease: 'power3.out', stagger: 0.08 }, ${end})`, `tl.fromTo('#end .mark circle', { scale: 0, transformOrigin: '50% 50%' }, { scale: 1, duration: 0.4, ease: 'back.out(3)' }, ${end + 0.25})`, `tl.fromTo('#end .c', { opacity: 0, x: -30, filter: 'blur(8px)' }, { opacity: 1, x: 0, filter: 'blur(0px)', duration: 0.3, ease: 'expo.out', stagger: 0.06 }, ${end + 0.3})`, `words('#end .what .w', ${end + 0.9})`, `tl.fromTo('#end .chips span', { opacity: 0, y: 14 }, { opacity: 1, y: 0, duration: 0.4, ease: 'expo.out', stagger: 0.08 }, ${end + 1.8})`, `flash(0.9, 0.6, ${end})`, `shake(${end}, 10)`)
fx('impact-bass-2', end - 0.12, 0.8)

// ─── the composition ───

const music = track('trailer')
const SCRIPT = `
const tl = gsap.timeline({ paused: true })
gsap.set('#wall', { perspective: 1800 })
// Shown from a to b; hidden by CSS before, so a cold seek to any frame lands right.
const on = (sel, a, b) => { tl.set(sel, { autoAlpha: 1 }, a); tl.set(sel, { autoAlpha: 0 }, b) }
const words = (sel, at) => tl.fromTo(sel, { opacity: 0, filter: 'blur(8px)' }, { opacity: 1, filter: 'blur(0px)', duration: 0.13, ease: 'power2.out', stagger: 0.067 }, at)
// A white flash fading out, held off until its moment (a fromTo shows its start before it otherwise).
const flash = (from, duration, at) => tl.fromTo('#flash', { opacity: from }, { opacity: 0, duration, ease: 'power2.out', immediateRender: false }, at)
// A hit's shake: a few frames thrown about, settling.
const shake = (at, px) => [1, -0.8, 0.6, -0.4, 0.2, 0].forEach((k, i) => tl.set('#stage', { x: k * px, y: -k * px * 0.6 }, at + i / 30))
${js.join('\n')}
window.__timelines = window.__timelines || {}
window.__timelines.main = tl
`

const CSS = `
:root { --ink: #070b16; --blue: #2f6bdb; --spark: #ff8a3d; --sky: #7fb0ff; }
body { margin: 0; background: var(--ink); }
#root { position: relative; width: 1920px; height: 1080px; overflow: hidden; background: var(--ink); color: #fff; font-family: Inter, sans-serif; }
#stage { position: absolute; inset: 0; }
#ground { position: absolute; inset: 0; background: radial-gradient(110% 80% at 50% 30%, #13254a 0%, var(--ink) 70%); }
#ground::after { content: ''; position: absolute; inset: 0; background: radial-gradient(rgba(255,255,255,.06) 1px, transparent 1.5px) 0 0 / 28px 28px; }

.shot, .type, .label, .logo, #wall { position: absolute; inset: 0; visibility: hidden; opacity: 0; }
.shot { overflow: hidden; z-index: 1; }
.shot .cam { position: absolute; left: 0; top: 0; width: 1440px; height: 750px; transform-origin: 0 0; }
.shot video, .tile video { display: block; width: 100%; height: 100%; }
/* A vignette, and a dark foot for the labels to stand on. */
.shot::after { content: ''; position: absolute; inset: 0; background: linear-gradient(to top, rgba(7,11,22,.88) 0%, rgba(7,11,22,0) 42%), radial-gradient(120% 95% at 50% 45%, transparent 55%, rgba(0,0,0,.4)); }
/* Of a CSS filter over a video HyperFrames keeps only the blur: darker and tinted take an overlay. */
.plate .cam { filter: blur(14px); }
.plate::after { background: radial-gradient(90% 80% at 30% 50%, rgba(7,11,22,.7), rgba(7,11,22,.9)); }
/* Every other picture of the flicker tinted blue. */
.tint::after { background: linear-gradient(rgba(47,107,219,.55), rgba(47,107,219,.55)); }

.w { display: inline-block; }
.type { z-index: 5; display: flex; flex-direction: column; justify-content: center; padding: 0 170px; }
.type .line { font-weight: 900; letter-spacing: -.04em; line-height: 1; }
.big .line, #roll .line { font-size: 172px; }
.mid .line { font-size: 112px; }
.mid .line + .line { margin-top: 18px; }
.stack .line { font-size: 120px; }
.stack .line + .line { margin-top: 10px; }
.accent, .slot b { color: var(--spark); }
.dim { color: #9fb0c9; font-weight: 700; font-size: 64px; letter-spacing: -.02em; }
.kicker { display: block; margin-bottom: 26px; font-size: 26px; font-weight: 700; letter-spacing: .22em; text-transform: uppercase; color: var(--spark); }
.slot { display: inline-block; height: 1.04em; overflow: hidden; vertical-align: top; }
.strip { display: flex; flex-direction: column; }
.strip b { display: block; height: 1.04em; font-weight: 900; }

.label { z-index: 5; inset: auto; left: 130px; bottom: 120px; }
.label::before { content: ''; display: block; width: 72px; height: 8px; border-radius: 4px; margin-bottom: 28px; background: var(--spark); }
.label .t { font-size: 104px; font-weight: 900; letter-spacing: -.04em; line-height: 1; text-shadow: 0 8px 50px rgba(0,0,0,.55); }
.label .sub { margin-top: 20px; font-size: 32px; font-weight: 700; color: #d6deeb; text-shadow: 0 4px 30px rgba(0,0,0,.6); }

.logo { z-index: 6; display: flex; flex-direction: column; align-items: center; justify-content: center; }
.logo .mark { width: 300px; height: 300px; overflow: visible; filter: drop-shadow(0 30px 80px rgba(47,107,219,.6)); }
.logo .mark path { stroke-dasharray: 60; }
.logo .name { margin-top: 40px; font-size: 130px; font-weight: 900; letter-spacing: -.04em; line-height: 1; }
.logo .c { display: inline-block; }
.logo .what { margin-top: 22px; font-size: 40px; font-weight: 700; color: #c8d3e6; }
.ring { position: absolute; left: 50%; top: 50%; width: 400px; height: 400px; margin: -200px 0 0 -200px; border-radius: 50%; border: 6px solid var(--spark); }
.end .lockup { display: flex; align-items: center; gap: 44px; }
.end .mark { width: 190px; height: 190px; }
.end .name { margin: 0; font-size: 190px; }
.end .what { margin-top: 44px; font-size: 38px; }
.chips { display: flex; gap: 16px; margin-top: 46px; }
.chips span { padding: 12px 26px; border-radius: 999px; font-size: 24px; font-weight: 700; letter-spacing: .08em; text-transform: uppercase; border: 2px solid rgba(255,255,255,.22); background: rgba(255,255,255,.06); }

#wall { z-index: 1; }
.plane { position: absolute; left: 50%; top: 50%; width: 2152px; height: 861px; margin: -430.5px 0 0 -1076px; display: grid; grid-template-columns: repeat(4, 520px); gap: 24px; transform-origin: 804px 430.5px; }
.tile { --lit: 0; width: 520px; height: 271px; border-radius: 12px; overflow: hidden; background: #fff; box-shadow: 0 30px 60px -20px rgba(0,0,0,.7), 0 0 0 calc(var(--lit) * 6px) var(--spark); filter: brightness(calc(.75 + var(--lit) * .6)); }
#flash { position: absolute; inset: 0; z-index: 9; background: #fff; opacity: 0; pointer-events: none; }
`

const audio = [
  `<audio id="music" class="clip" src="music.mp3" data-start="0" data-duration="${(end + 0.3).toFixed(3)}" data-volume="1" data-fade-out="0.3" data-track-index="10"></audio>`,
  ...sfx.map((s, i) => `<audio id="fx${i}" class="clip" src="sfx/${s.name}.mp3" data-start="${s.at.toFixed(3)}" data-duration="${Math.min(sfxLength[s.name].duration, END - s.at).toFixed(3)}" data-volume="${s.volume}" data-track-index="${11 + i % 3}"></audio>`),
]

const page = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=1920, height=1080">
<script src="https://cdn.jsdelivr.net/npm/gsap@3.14.2/dist/gsap.min.js"></script>
<style>${CSS}</style>
</head>
<body>
<div id="root" data-composition-id="main" data-start="0" data-duration="${END.toFixed(3)}" data-fps="60" data-width="1920" data-height="1080">
<div id="stage">
<div id="ground"></div>
${html.join('\n')}
<div id="flash"></div>
</div>
${audio.join('\n')}
</div>
<script>${SCRIPT}</script>
</body>
</html>
`

rmSync(HF, { recursive: true, force: true })
mkdirSync(`${HF}clips`, { recursive: true })
mkdirSync(`${HF}sfx`)
writeFileSync(`${HF}index.html`, page)
for (const file of files)
  linkSync(file, `${HF}clips/${basename(file)}`)
for (const name of new Set(sfx.map(s => s.name)))
  copyFileSync(`${SFX}${name}.mp3`, `${HF}sfx/${name}.mp3`)
copyFileSync(music.file, `${HF}music.mp3`)
writeFileSync(VIDEO.replace(/\.mp4$/, '-credits.txt'), `${music.credit}\n`)
console.log(`${HF}index.html: ${END.toFixed(1)} s, ${files.size} clips, ${sfx.length} sounds`)
hyperframes(HF, VIDEO, process.argv.slice(2))
