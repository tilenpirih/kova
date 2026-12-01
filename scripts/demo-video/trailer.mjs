// The trailer: about a minute cut to its track (sound.mjs's 'trailer'), from the clips tour.mjs recorded and 3D shots
// Blender renders of them (stage.py: lit devices whose screens play a clip). The track is edited to fit: two bars of its
// thin opening, the build, half of each drop, the dead stop between them, its own ending. Over it: a dark monitor, the
// screen coming on, an arc of screens stepped a beat at a time, a dive into one, the mark drawn on the drop, a feature
// every two beats, the new ones in the silence, a wall of screens on the second drop, the end card on its last bar.
//   node scripts/demo-video/trailer.mjs                   → .work/out/kova-trailer.mp4 (1080p, RES=4k for 4K; 60 fps)
//   STAGE=0.5 node scripts/demo-video/trailer.mjs render --output x.mp4   → 3D at half size, for a quick look
//   node scripts/demo-video/trailer.mjs snapshot --at 17  → any other hyperframes command, on the same project
//   node scripts/demo-video/trailer.mjs check             → contrast, layout and reading time, as each line is fully in
//   python beats.py .work/stage/music-edit.wav 127        → the edit's downbeats against the cuts (needs beat_this)
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { copyFileSync, existsSync, linkSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { basename } from 'node:path'
import { CLI, hyperframes, installCli, RES, track } from './sound.mjs'

installCli()
const DIR = new URL('.', import.meta.url).pathname
const WORK = `${DIR}.work/`
const OUT = `${WORK}out/`
const HF = `${WORK}trailer/`
const STAGE = `${WORK}stage/`
const VIDEO = `${OUT}kova-trailer.mp4`
// The 3D at the film's size: half of 4K for 1080p.
const SCALE = Number(process.env.STAGE ?? (RES === '4k' ? 1 : 0.5))
const SFX = `${CLI}node_modules/hyperframes/dist/skills/media-use/audio/assets/sfx/`
// The studio stage.py lights its shots with and reflects in the glass: Poly Haven's studio_small_09 (CC0).
const HDRI = `${WORK}hdri/studio_small_09_2k.exr`
const sfxLength = JSON.parse(readFileSync(`${SFX}manifest.json`, 'utf8'))

// ─── the music: the track's bars, edited ───

// Furious Freak holds 127 BPM from its first beat (beat_this's beats fit it within 5 ms; its 20 ms frames make a
// median of them read 125): the drop's downbeat, bar 23, at 45.38 s (and the kick's onset in ffmpeg's decoding). Bars:
// 0–13 thin, 14 a pickup, 15–21 the bass in, 22 the bass out, 23–54 the drop, 55 its decay, 56–61 silence, 62 a rebuild,
// 63–94 the second drop, 95 the ending. The trailer's beats were checked by running beat_this on the edit.
const BEAT = 60 / 127
const BAR = 4 * BEAT
// The build and the rebuild sit a little earlier on that grid than the drops (measured on the edit, as above).
const srcBar = k => 45.38 + (k - 23) * BAR + (k < 23 ? -0.04 : k >= 55 && k < 63 ? -0.035 : 0)
// Phrases of eight end on a fill: half a drop is its first seven bars and its last.
const EDIT = [[13, 14], [15, 22], [23, 29], [54, 54], [55, 55], [59, 62], [63, 69], [94, 94], [95, null]]
/** Seconds into the trailer of beat q (four a bar), on the edit's grid. */
const T = q => +(q * BEAT).toFixed(3)
// The end card holds a moment after the track's last note (it rings out ~2.6 s past the downbeat), then fades out.
const END = T(124) + 3.8

function editMusic() {
  const src = track('trailer')
  const out = `${STAGE}music-edit.wav`
  // A few ms of fade at each join: no click, and the grid stays exact (a crossfade would shorten every join).
  const parts = EDIT.map(([a, b], i) => {
    const s = srcBar(a) - 0.01
    const e = b === null ? null : s + (b + 1 - a) * BAR
    return `[0:a]atrim=start=${s.toFixed(3)}${e ? `:end=${e.toFixed(3)}` : ''},asetpts=PTS-STARTPTS,afade=t=in:d=0.004${e ? `,afade=t=out:st=${(e - s - 0.006).toFixed(3)}:d=0.006` : ''}[p${i}]`
  })
  const filter = `${parts.join(';')};${EDIT.map((_, i) => `[p${i}]`).join('')}concat=n=${EDIT.length}:v=0:a=1[m]`
  mkdirSync(STAGE, { recursive: true })
  run('ffmpeg', ['-v', 'error', '-y', '-i', src.file, '-filter_complex', filter, '-map', '[m]', '-ar', '48000', out])
  return { file: out, credit: src.credit }
}

// ─── the clips ───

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
/** A smaller copy of a clip, for screens that are never big: Blender decodes a dozen at once. */
function proxy(file) {
  const out = `${WORK}proxy/${basename(file)}`
  if (!existsSync(out) || statSync(out).mtimeMs < statSync(file).mtimeMs) {
    mkdirSync(`${WORK}proxy`, { recursive: true })
    run('ffmpeg', ['-v', 'error', '-y', '-i', file, '-vf', 'scale=1280:-2', '-c:v', 'libx264', '-crf', '16', '-g', '30', '-pix_fmt', 'yuv420p', out])
  }
  return out
}
/** A screen's picture for stage.py: a clip from a moment. */
function screen(name, cap, after = 0, { rate = 1, small = false } = {}) {
  const m = moment(name, cap, after)
  return { clip: small ? proxy(m.clip.file) : m.clip.file, at: +m.t.toFixed(3), rate }
}

// ─── what the film is made of ───

const html = []
const js = []
const sfx = []
const files = new Set()
const shots = []
let n = 0
const fx = (name, at, volume = 0.3) => sfx.push({ name, at, volume })
const readAt = [] // when each line of text is fully in, for check
const esc = s => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c])
const words = s => s.split(' ').map(w => `<span class="w">${esc(w)}</span>`).join(' ')

// A framing of the page (1440 × 750 CSS px): [x, y] at the centre of the frame, zoom 1 = the page just covering it.
const COVER = 1080 / 750
function frame([x = 720, y = 375, zoom = 1] = []) {
  const s = COVER * zoom
  return { x: +Math.min(0, Math.max(1920 - 1440 * s, 960 - x * s)).toFixed(1), y: +Math.min(0, Math.max(1080 - 750 * s, 540 - y * s)).toFixed(1), scale: +s.toFixed(4) }
}

let last = null // the picture before, for a whip to throw out
/** How a picture comes in at t0: cut (lands a touch large), whip (thrown in from the side), blur, none. */
function arrive(id, t0, { into = 'cut', dir = 1, flash = 0 }) {
  if (into === 'cut')
    js.push(`tl.fromTo('#${id}', { scale: 1.06 }, { scale: 1, duration: 0.35, ease: 'expo.out' }, ${t0})`)
  if (into === 'whip') {
    if (last)
      js.push(`tl.fromTo('#${last}', { x: 0, filter: 'blur(0px)' }, { x: ${-320 * dir}, filter: 'blur(18px)', duration: 0.12, ease: 'power3.in', immediateRender: false }, ${(t0 - 0.12).toFixed(3)})`)
    js.push(`tl.fromTo('#${id}', { x: ${320 * dir}, filter: 'blur(18px)' }, { x: 0, filter: 'blur(0px)', duration: 0.16, ease: 'power3.out' }, ${t0})`)
    fx('whoosh-short', t0 - 0.15, 0.2)
  }
  if (into === 'blur')
    js.push(`tl.fromTo('#${id}', { opacity: 0, filter: 'blur(10px)' }, { opacity: 1, filter: 'blur(0px)', duration: 0.25, ease: 'power2.out' }, ${t0})`)
  if (flash)
    js.push(`flash(${flash}, 0.3, ${t0})`)
  last = id
}

/** A recorded clip full frame from beat a to b, the camera from one framing to another. */
function shot(a, b, { clip, cap, after = 0, rate = 1.5, from, to, ease = 'power1.inOut', look = '', ...how }) {
  const [t0, t1] = [T(a), T(b)]
  const m = moment(clip, cap, after)
  if (m.t + (t1 - t0) * rate > m.clip.duration + 0.01)
    console.warn(`${clip}: runs past its end at ${m.t.toFixed(1)} s`)
  files.add(m.clip.file)
  const id = `s${n++}`
  to ??= [...(from ?? [720, 375, 1]).slice(0, 2), (from?.[2] ?? 1) * 1.07]
  html.push(`<div id="${id}" class="shot ${look}"><div class="cam"><video id="v${n++}" src="clips/${basename(m.clip.file)}" data-start="${t0}" data-duration="${(t1 - t0).toFixed(3)}" data-media-start="${m.t.toFixed(3)}" data-playback-rate="${rate}" muted playsinline></video></div></div>`)
  js.push(`on('#${id}', ${t0}, ${t1})`, `tl.fromTo('#${id} .cam', ${JSON.stringify(frame(from))}, { ...${JSON.stringify(frame(to))}, duration: ${(t1 - t0).toFixed(3)}, ease: '${ease}' }, ${t0})`)
  arrive(id, t0, how)
  return id
}

/** Keys for stage.py's camera, from [beat, pos, aim, lens] relative to the shot's start. */
const cam = keys => keys.map(([q, pos, aim, lens = 50]) => ({ t: T(q), pos, aim, lens }))
/** A 3D shot from beat a to b: stage.py renders it (once per content), it plays full frame. */
function stage(a, b, spec, how = { into: 'none' }) {
  const [t0, t1] = [T(a), T(b)]
  const full = { ...spec, duration: +(t1 - t0).toFixed(3) }
  const clips = full.devices.filter(d => d.clip).map(d => `${d.clip}:${statSync(d.clip).mtimeMs}`)
  const key = createHash('sha1').update(JSON.stringify(full) + clips.join() + SCALE + readFileSync(`${DIR}stage.py`)).digest('hex').slice(0, 10)
  full.file = `${spec.name}-${SCALE}-${key}.mp4`
  shots.push(full)
  const id = `g${n++}`
  html.push(`<div id="${id}" class="shot stage"><video id="v${n++}" src="stage/${full.file}" data-start="${t0}" data-duration="${(t1 - t0).toFixed(3)}" muted playsinline></video></div>`)
  js.push(`on('#${id}', ${t0}, ${t1})`)
  arrive(id, t0, how)
  return id
}

/**
 * Screens in a row (axis x) or a stack (axis z), the camera stepping from one to the next on every beat: holding just
 * past the beat, then moving, motion-blurred, to land on the next.
 */
function rail(a, name, items, { axis = 'x', flash = 0.45 } = {}) {
  const at = i => axis === 'x' ? [+(i * 2.25).toFixed(3), 0, 0] : [0, 0, +(-i * 1.25).toFixed(3)]
  const devices = items.map(([clip, cap, after], i) => ({ kind: 'panel', ...screen(clip, cap, after, { rate: 1.5 }), pos: at(i), rot: axis === 'x' ? [0, 0, (i % 2 ? -1 : 1) * 9] : [(i % 2 ? -1 : 1) * 6, 0, 0] }))
  // 40 mm at 2.9 m: a screen fills three quarters of the frame's width.
  const view = i => [[at(i)[0], -2.9, at(i)[2] + 0.05], at(i)]
  const keys = items.flatMap((_, i) => [[i, ...view(i), 40], [i + 0.45, ...view(i), 40]])
  return stage(a, a + items.length, { name, fstop: 2.4, floor: axis === 'x', devices, camera: cam(keys) }, { into: 'cut', flash })
}

/** A feature's name: words blurring in on its beat, on a dark ground of its own so it reads over anything. */
function label(a, b, text, sub = '', where = '') {
  const id = `l${n++}`
  html.push(`<div id="${id}" class="label ${where}"><i class="bar"></i><div class="t">${words(text)}</div>${sub ? `<div class="sub">${esc(sub)}</div>` : ''}</div>`)
  // The bar sweeps in with the words: shown before them, it flashed alone for a frame or two.
  js.push(`on('#${id}', ${T(a)}, ${T(b)})`, `tl.fromTo('#${id} .bar', { scaleX: 0 }, { scaleX: 1, duration: 0.25, ease: 'power3.out' }, ${T(a)})`, `words('#${id} .w', ${T(a) + 0.04})`)
  readAt.push(Math.min(T(a) + 0.7, (T(a) + T(b)) / 2 + 0.15))
  if (sub)
    js.push(`tl.fromTo('#${id} .sub', { opacity: 0 }, { opacity: 1, duration: 0.2 }, ${T(a) + 0.15})`)
}

/** Big type from beat a to b, each [beat, html] part on its beat, word by word, on a dark ground of its own. */
function type(a, b, parts, cls = '') {
  const id = `t${n++}`
  html.push(`<div id="${id}" class="type ${cls}"><div class="box">${parts.map(([, text], i) => `<div class="line p${i}">${text}</div>`).join('')}</div></div>`)
  js.push(`on('#${id}', ${T(a)}, ${T(b)})`, `tl.fromTo('#${id} .box', { '--ground': 0 }, { '--ground': 1, duration: 0.3, ease: 'power2.out' }, ${T(a)})`)
  parts.forEach(([at], i) => js.push(`words('#${id} .p${i} .w', ${T(at) - 0.04})`))
  readAt.push(Math.min(T(parts.at(-1)[0]) + 0.5, T(b) - 0.05))
}

// ─── the film, beat by beat (q: four a bar) ───

const ARC_R = 4.6
function arcPanel(i, step = 28, first = -98) {
  const th = (first + i * step) * Math.PI / 180
  const at = [+(ARC_R * Math.sin(th)).toFixed(3), +(ARC_R * Math.cos(th)).toFixed(3), 0]
  return { pos: at, rot: [0, 0, -(first + i * step)], aim: at }
}

// q0–8, the thin opening: a monitor in the dark, off, its black glass catching the lights.
stage(0, 8, {
  name: 'dark',
  fstop: 2,
  lights: { key: 0.25, rim: 0.7, top: 0.3, glow: 1.3 },
  devices: [{ kind: 'monitor', ...screen('signin', 'Home:', 0.3), power: [[0, 0]] }],
  camera: cam([[0, [-2.4, -3.4, 0.75], [0, 0, -0.1], 45], [8, [-4.3, -0.6, 0.35], [0, 0, -0.1], 50]]),
})
type(0, 8, [[1, words('Your team\'s code')], [3, `${words('deserves a better')} <span class="w accent">home.</span>`]], 'top')

// q8–16, the bass comes in: the screen with it, the camera round to its front.
stage(8, 16, {
  name: 'poweron',
  devices: [{ kind: 'monitor', ...screen('signin', 'Home:', 0.3), power: [[0, 0], [0.04, 0.8], [0.1, 0.1], [0.18, 0.9], [0.26, 0.35], [0.4, 1]] }],
  camera: cam([[0, [-4.3, -0.6, 0.35], [0, 0, -0.1], 50], [8, [-1.5, -3.9, 0.15], [0, 0, 0], 45]]),
})
type(9, 16, [[9, words('A git forge')], [11, `${words('you host')} <span class="w accent">yourself.</span>`]], 'low')

// q16–24: an arc of screens round the camera, which turns to the next on every beat; its name with it.
const ARC = [['Code', 'code', 'Highlighted code', 0.5], ['History', 'commits', 'A commit', 0.5], ['Issues', 'issues', 'Issues: labels', 0.5], ['Boards', 'board', 'Drag a card', 0.6], ['Reviews', 'review', 'Files changed', 0.6], ['Wiki', 'wiki', 'The wiki', 0.5], ['Time', 'time-report', 'The report', 0.5], ['Teams', 'org', 'Acme Studio is an organization', 0.5]]
stage(16, 24, {
  name: 'arc',
  fstop: 2.4,
  devices: ARC.map(([, clip, cap, after], i) => ({ kind: 'panel', ...screen(clip, cap, after, { small: true }), ...arcPanel(i) })),
  // On the beat: hold the screen until just past the beat, then turn to the next.
  camera: cam(ARC.flatMap((_, i) => [[i, [0, 0, 0.05], arcPanel(i).aim, 40], [i + 0.45, [0, 0, 0.05], arcPanel(i).aim, 40]]).concat([[8, [0, 0, 0.05], arcPanel(7).aim, 40]])),
})
ARC.forEach(([word], i) => {
  type(16 + i, 17 + i, [[16 + i, `<span class="w">${word}</span>`]], 'word')
  fx('click-soft', T(16 + i), 0.25)
})

// q24–32: a dive into the board until its screen is the frame; the clip goes on full frame from there.
stage(24, 32, {
  name: 'dive',
  devices: [{ kind: 'monitor', ...screen('board', 'Drag a card', 0.2) }],
  // 50 mm, 20.25 mm high: 1 m of screen fills the height at 2.469 m.
  camera: cam([[0, [2.4, -6.8, 1.0], [0, 0, -0.15], 35], [5, [0.7, -4.4, 0.35], [0, 0, 0], 45], [8, [0, -2.469, 0], [0, 0, 0], 50]]),
})
type(24, 30, [[25, words('Everything your team needs,')], [27, words('in one place.')]], 'top')
fx('whoosh-cinematic', T(24), 0.3)
shot(32, 34, { clip: 'board', cap: 'Drag a card', after: 0.2 + T(8), rate: 1, from: [720, 375, 1], to: [730, 380, 1.1], into: 'none' })
rail(34, 'rail-pre', [['code', 'Highlighted code', 1], ['review', 'Files changed', 1]], { flash: 0 })

// q36–44: the bass drops out; the mark turns to face the camera in the dark, and draws itself on the drop.
stage(36, 44, {
  name: 'reveal',
  fstop: 3.2,
  lights: { key: 0.6, top: 0.5 },
  devices: [{ kind: 'logo', scale: 0.82, pos: [0, 0, 0.33], rot: [[0, [0, 0, -82]], [3.5, [0, 0, -14]], [4, [0, 0, 0]]].map(([q, r]) => [T(q), r]), draw: [[T(4), 0], [T(4) + 0.55, 1]], dot: [[T(4) + 0.4, 0.01], [T(4) + 0.75, 1]] }],
  camera: cam([[0, [0.9, -6.6, 0.25], [0, 0, 0.05], 70], [4, [0.25, -6.0, 0.15], [0, 0, 0.05], 70], [8, [-0.2, -5.6, 0.1], [0, 0, 0.05], 70]]),
})
// Where the name will land, so the two read as one: "Meet … Kova".
type(37.5, 40, [[38, `<span class="w">Meet</span>`]], 'under')
html.push(`<div id="name" class="wordmark"><div class="name">${[...'Kova'].map(c => `<span class="c">${c}</span>`).join('')}</div><div class="what">${words('self-hosted git forge')}</div></div>`)
js.push(`on('#name', ${T(40)}, ${T(44)})`, `tl.fromTo('#name .c', { opacity: 0, y: 40, filter: 'blur(8px)' }, { opacity: 1, y: 0, filter: 'blur(0px)', duration: 0.3, ease: 'expo.out', stagger: 0.06 }, ${T(40) + 0.2})`, `words('#name .what .w', ${T(41)})`, `flash(0.95, 0.45, ${T(40)})`, `shake(${T(40)}, 14)`)
fx('riser', T(40) - 10.03, 0.3)
fx('impact-bass-1', T(40), 0.8)
fx('sparkle', T(40) + 0.45, 0.3)

// q44–68, the drop: a feature every two beats, its screen whole on a device, the camera moving round it in one of a
// few ways; its name on a ground of its own.
const MOVES = {
  swingL: scr => ({ fstop: 2.2, devices: [{ kind: 'panel', ...scr, rot: [0, 0, 18] }], camera: cam([[0, [2.6, -2.7, 0.35], [0, 0, 0], 40], [2, [-0.5, -3.0, 0.1], [0.1, 0, 0], 45]]) }),
  swingR: scr => ({ fstop: 2.2, devices: [{ kind: 'panel', ...scr, rot: [0, 0, -18] }], camera: cam([[0, [-2.6, -2.7, 0.35], [0, 0, 0], 40], [2, [0.5, -3.0, 0.1], [-0.1, 0, 0], 45]]) }),
  dolly: scr => ({ fstop: 2, devices: [{ kind: 'monitor', ...scr }], camera: cam([[0, [-2.2, -2.6, -0.45], [0, 0, 0], 35], [2, [1.4, -2.8, -0.2], [0, 0, 0], 40]]) }),
  push: scr => ({ fstop: 2.4, devices: [{ kind: 'panel', ...scr, rot: [0, 6, -12] }], camera: cam([[0, [-0.4, -5.2, 0.6], [0, 0, 0], 50], [2, [0.2, -3.4, 0.25], [0, 0, 0], 50]]) }),
  crane: scr => ({ fstop: 2.2, devices: [{ kind: 'monitor', ...scr }], camera: cam([[0, [0.5, -3.0, 1.7], [0, 0, -0.1], 40], [2, [-0.2, -2.95, 0.1], [0, 0, 0], 40]]) }),
  // A laptop on the floor (its screen's middle 0.45 m down), the camera coming round to face it.
  laptop: scr => ({ fstop: 2.2, devices: [{ kind: 'laptop', ...scr, pos: [0, 0, -0.43] }], camera: cam([[0, [2.5, -2.9, 0.4], [0, 0.05, -0.5], 38], [2, [0.5, -3.3, 0.05], [0, 0.1, -0.45], 42]]) }),
  // Its two screens side by side, each phone showing one.
  phones: scr => ({ fstop: 2.8, devices: [
    { kind: 'phone', ...scr, crop: [0.2271, 0.026, 0.4601, 0.9747], pos: [-0.36, 0, 0], rot: [[0, [0, 0, 40]], [T(2), [0, 0, 14]]] },
    { kind: 'phone', ...scr, crop: [0.5396, 0.026, 0.7726, 0.9747], pos: [0.36, 0.25, 0], rot: [[0, [0, 0, -40]], [T(2), [0, 0, -14]]] },
  ], camera: cam([[0, [0, -3.6, 0.2], [0, 0, 0], 55], [2, [0, -3.1, 0.1], [0, 0, 0], 55]]) }),
}
const MONTAGE = [
  ['Browse code', 'push', 'code', 'The tree holds', 0.6],
  ['Code review', 'swingL', 'review', 'Files changed', 1],
  ['Jump anywhere', 'swingR', 'code', 'Ctrl+K', 1.2],
  ['Blame, history', 'crane', 'code', 'Blame', 1],
  ['Kanban boards', 'dolly', 'board', 'Drag a card', 1.2],
  ['Pull requests', 'push', 'pull', 'Pull requests:', 0.3],
  ['Suggested changes', 'swingL', 'review', 'The suggestion shows', 0.4],
  ['Clean merges', 'swingR', 'review', 'Merge, squash', 0.5],
  ['Eleven themes', 'push', 'settings', 'Eleven themes', 1],
  ['Time tracking', 'crane', 'time', 'Bob, a developer', 0.8],
  ['Plain git', 'laptop', 'terminal', '…and commits', 0.3],
  ['On phones', 'phones', 'phone', '', 2.5],
]
// Names only, of two words: two beats are too short to read a second line (hyperframes check's reading floor).
MONTAGE.forEach(([name, move, clip, cap, after], i) => {
  const a = 44 + 2 * i
  stage(a, a + 2, { name: `m-${i}`, ...MOVES[move](screen(clip, cap, after, { rate: 1.5 })) }, { into: i % 2 ? 'whip' : 'cut', dir: i % 4 === 1 ? 1 : -1, flash: i % 2 ? 0 : 0.3 })
  label(a, a + 2, name)
})

// q68–72, the fill: half a beat a picture, every other one tinted, into the dead stop.
const FLICKER = [['code', 'Blame', 1], ['board', 'Drag a card', 2], ['review', 'Files changed', 1], ['settings', 'Eleven themes', 2], ['pull', 'Its checks', 1], ['wiki', 'The wiki', 2], ['time', 'Stop it', 1], ['admin', 'A theme', 2]]
FLICKER.forEach(([clip, cap, after], i) => shot(68 + i / 2, 68.5 + i / 2, { clip, cap, after, rate: 1, from: [720, 375, 1], into: 'none', look: i % 2 ? 'tint' : '' }))
fx('glitch-3', T(68), 0.25)

// q72–88, the silence: one monitor in the dark, the camera drifting round it; what's new, one a bar.
const BREAK = [[-2.7, -3.6, 0.45], [2.7, -3.6, 0.2]]
function breakCam(q0, q1, down = 0) {
  const at = q => BREAK[0].map((p, i) => +(p + (BREAK[1][i] - p) * q / 16 - (i === 2 ? down : 0)).toFixed(3))
  return cam([[0, at(q0), [0, 0, -0.05 - down], 50], [q1 - q0, at(q1), [0, 0, -0.05 - down], 50]])
}
const MOOD = { key: 0.45, rim: 1.3, top: 0.2, glow: 0.9 }
const NEW = [['subgroups', 'Acme\'s members', 0.5, 'Subgroups', 'organizations within organizations'], ['confidential', '', 1, 'Confidential issues', 'on public repositories'], ['snippets', '', 1, 'Snippets', 'gists, with history']]
NEW.forEach(([clip, cap, after, name, sub], i) => {
  const a = 72 + 4 * i
  // The last on a laptop on the floor, its screen 0.43 m lower: the camera drifts on, lower.
  const laptop = i === 2
  const device = { kind: laptop ? 'laptop' : 'monitor', ...screen(clip, cap, after, { rate: 1.2 }), ...(laptop && { pos: [0, 0, -0.43] }) }
  stage(a, a + 4, { name: `break-${i}`, lights: MOOD, devices: [device], camera: breakCam(4 * i, 4 * i + 4, laptop ? 0.4 : 0) }, { into: i ? 'blur' : 'none' })
  label(a, a + 4, name, sub, 'right')
})
type(72, 76, [[72, `<span class="kicker">${words('New in Kova')}</span>`]], 'top')
stage(84, 88, { name: 'break-3', lights: MOOD, devices: [{ kind: 'monitor', ...screen('admin', 'Storage', 1), power: [[0, 1], [0.3, 0.18]] }], camera: breakCam(12, 16) }, { into: 'blur' })
type(84, 88, [[84, words('One Node process.')], [85.5, words('One SQLite file.')]], 'mid')

// q88–96, the rebuild and the second drop: back from one screen to a wall of them, then across it.
const WALL = [['code', 'Highlighted code', 1], ['board', 'Drag a card', 1], ['issues', 'An issue', 1], ['commits', 'A commit', 1], ['settings', 'Eleven themes', 3], ['review', 'Files changed', 2], ['pull', 'Pull requests', 1], ['wiki', 'The wiki', 2], ['time-report', 'The report', 2], ['admin', 'A theme', 2], ['org-board', 'The organization', 2], ['subgroups', 'They nest', 1], ['edit', 'Small changes', 2], ['notifications', '', 1], ['snippets', '', 1]]
const WALL_R = 7
stage(88, 96, {
  name: 'wall',
  fstop: 2.8,
  floor: false,
  lights: { key: 0.5, glow: 0 },
  devices: WALL.map(([clip, cap, after], i) => {
    const th = (i % 5 - 2) * 18
    const r = th * Math.PI / 180
    return { kind: 'panel', ...screen(clip, cap, after, { small: true }), pos: [+(WALL_R * Math.sin(r)).toFixed(3), +(WALL_R * Math.cos(r)).toFixed(3), 1.15 * Math.floor(i / 5)], rot: [0, 0, -th] }
  }),
  camera: cam([[0, [0, WALL_R - 2.469, 1.15], [0, WALL_R, 1.15], 50], [4, [0, 1.2, 1.5], [0, WALL_R, 1.15], 35], [8, [1.8, 2.4, 1.0], [-1.6, WALL_R, 1.3], 35]]),
}, { into: 'blur' })
type(88, 92, [[88, `${words('One container')} <span class="w accent">to run.</span>`]], 'mid')
js.push(`flash(0.9, 0.4, ${T(92)})`, `shake(${T(92)}, 10)`)
fx('whoosh-cinematic', T(88), 0.3)
fx('impact-bass-1', T(92), 0.6)

// q96–112: a picture a beat, as two rails of screens: along a row, then down a stack; a flash on each bar.
const FINALE = [['review', 'Files changed', 2], ['board', 'Dropped in the last column', 0.5], ['settings', 'Eleven themes', 3], ['code', 'Its first line', 2], ['wiki', 'Drop or attach', 2], ['admin', 'A theme from one colour', 1.5], ['time-report', 'This week', 1.5], ['pull', 'Pull requests:', 0.5], ['commits', 'A commit', 0.6], ['org-board', 'The organization', 1], ['new-issue', 'Markdown with a toolbar', 1.5], ['edit', 'Small changes', 2], ['refs', 'Releases', 1], ['terminal', '…and commits', 0.5], ['issues', 'Milestones', 0.5], ['subgroups', 'They nest', 1]]
rail(96, 'rail-a', FINALE.slice(0, 8))
rail(104, 'rail-b', FINALE.slice(8), { axis: 'z' })
js.push(`flash(0.35, 0.3, ${T(100)})`, `flash(0.35, 0.3, ${T(108)})`)

// q112–116: once round a monitor in a bar; q116–120 half a beat a picture again.
stage(112, 116, {
  name: 'orbit',
  fstop: 2.4,
  devices: [{ kind: 'monitor', ...screen('code', 'Highlighted code', 1, { rate: 1.5 }) }],
  camera: cam([[0, [-3.4, -1.0, 0.4], [0, 0, 0], 40], [2, [0, -3.5, 0.15], [0, 0, 0], 40], [4, [3.4, -1.0, 0.4], [0, 0, 0], 40]]),
}, { into: 'cut', flash: 0.45 })
FLICKER.forEach(([clip, cap, after], i) => shot(116 + i / 2, 116.5 + i / 2, { clip, cap, after: after + 1, rate: 1, from: [720, 375, 1], into: 'none', look: i % 2 ? 'tint' : '' }))

// q120–end: the mark flies in spinning on the last fill and settles; its name and what it is under it.
const tail = END - T(120)
stage(120, END / BEAT, {
  name: 'end',
  fstop: 3.2,
  lights: { key: 0.6, top: 0.5 },
  devices: [{ kind: 'logo', scale: 0.82, back: true, pos: [[0, [0, 6, 0.33]], [T(4), [0, 0, 0.33]]], rot: [[0, [0, 0, -540]], [T(4), [0, 0, 0]], [tail, [0, 0, 6]]], draw: 1, dot: 1 }],
  camera: cam([[0, [0, -6.2, 0.1], [0, 0, 0.05], 70], [tail / BEAT, [0, -5.7, 0.08], [0, 0, 0.05], 70]]),
})
html.push(`<div id="end" class="wordmark end"><div class="name">${[...'Kova'].map(c => `<span class="c">${c}</span>`).join('')}</div><div class="what">${words('A lightweight self-hosted git forge, with a UI people enjoy using.')}</div><div class="chips"><span>One container</span><span>One SQLite file</span><span>AGPL-3.0</span></div></div>`)
js.push(`on('#end', ${T(124)}, ${END})`, `tl.fromTo('#end .c', { opacity: 0, y: 30, filter: 'blur(8px)' }, { opacity: 1, y: 0, filter: 'blur(0px)', duration: 0.3, ease: 'expo.out', stagger: 0.06 }, ${T(124)})`, `words('#end .what .w', ${T(124) + 0.6})`, `tl.fromTo('#end .chips span', { opacity: 0, y: 14 }, { opacity: 1, y: 0, duration: 0.4, ease: 'expo.out', stagger: 0.08 }, ${T(124) + 1.5})`, `flash(0.85, 0.5, ${T(124)})`)
fx('impact-bass-2', T(124) - 0.12, 0.6)
// Up from black at the start, down to it at the end.
js.push(`tl.fromTo('#fade', { opacity: 1 }, { opacity: 0, duration: 0.6, ease: 'power1.out' }, 0)`, `tl.fromTo('#fade', { opacity: 0 }, { opacity: 1, duration: 0.7, ease: 'power1.in', immediateRender: false }, ${(END - 0.7).toFixed(3)})`)

// ─── 3D: whatever stage.py hasn't rendered yet ───

mkdirSync(STAGE, { recursive: true })
const music = editMusic()
// All of them too, for stills: blender -b -P stage.py -- .work/stage/all.json OUT --scale 0.5 --frame 0.5 --hdri …
writeFileSync(`${STAGE}all.json`, JSON.stringify(shots, null, 1))
if (process.env.PLAN) // only the plan: shots.json for stills
  process.exit(0)
const missing = shots.filter(s => !existsSync(`${STAGE}${s.file}`))
if (missing.length) {
  console.log(`stage.py: ${missing.map(s => s.name).join(', ')}`)
  writeFileSync(`${STAGE}shots.json`, JSON.stringify(missing, null, 1))
  if (!existsSync(HDRI)) {
    mkdirSync(`${WORK}hdri`, { recursive: true })
    run('curl', ['-sfL', '--max-time', '300', '-o', HDRI, 'https://dl.polyhaven.org/file/ph-assets/HDRIs/exr/2k/studio_small_09_2k.exr'])
  }
  run('blender', ['-b', '-P', `${DIR}stage.py`, '--', `${STAGE}shots.json`, STAGE, '--scale', String(SCALE), '--hdri', HDRI])
  // Blender exits 0 when its Python fails.
  const failed = missing.filter(s => !existsSync(`${STAGE}${s.file}`)).map(s => s.name)
  if (failed.length)
    throw new Error(`stage.py rendered no ${failed.join(', ')}`)
}

// ─── the composition ───

const SCRIPT = `
const tl = gsap.timeline({ paused: true })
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
:root { --ink: #04060c; --blue: #2f6bdb; --spark: #ff8a3d; }
body { margin: 0; background: var(--ink); }
#root { position: relative; width: 1920px; height: 1080px; overflow: hidden; background: var(--ink); color: #fff; font-family: Inter, sans-serif; }
#stage { position: absolute; inset: 0; }

.shot, .type, .label, .wordmark { position: absolute; inset: 0; visibility: hidden; opacity: 0; }
.shot { overflow: hidden; z-index: 1; }
.shot .cam { position: absolute; left: 0; top: 0; width: 1440px; height: 750px; transform-origin: 0 0; }
.shot video { display: block; width: 100%; height: 100%; }
.stage video { object-fit: cover; }
.shot:not(.stage)::after { content: ''; position: absolute; inset: 0; background: radial-gradient(120% 95% at 50% 45%, transparent 55%, rgba(0,0,0,.4)); }
/* Of a CSS filter over a video HyperFrames keeps only the blur: tinted takes an overlay. */
.tint::after { background: linear-gradient(rgba(47,107,219,.55), rgba(47,107,219,.55)) !important; }

.w { display: inline-block; }
/* Type always stands on its own dark ground: a soft pool of ink behind it, whatever is under it. */
.type { z-index: 5; display: flex; padding: 0 150px; }
.type .box { --ground: 0; position: relative; align-self: center; }
.type .box::before { content: ''; position: absolute; inset: -90px -160px; z-index: -1; opacity: var(--ground); background: radial-gradient(closest-side, rgba(4,6,12,.82), rgba(4,6,12,.55) 60%, transparent); }
.type .line { font-size: 112px; font-weight: 900; letter-spacing: -.04em; line-height: 1.02; text-shadow: 0 6px 40px rgba(0,0,0,.6); }
.type .line + .line { margin-top: 12px; }
.type.top { align-items: flex-start; padding-top: 110px; }
.type.top .box { align-self: flex-start; }
.type.low .box { align-self: flex-end; margin-bottom: 120px; }
.type.mid { justify-content: center; text-align: center; }
.type.under { justify-content: center; text-align: center; }
.type.under .box { align-self: flex-end; margin-bottom: 150px; }
.type.under .line { font-size: 140px; }
.type.word { padding: 90px 130px; }
.type.word .box { align-self: flex-start; }
.type.word .line { font-size: 150px; }
.accent { color: var(--spark); }
.kicker { font-size: 30px; font-weight: 700; letter-spacing: .24em; text-transform: uppercase; color: var(--spark); }

.label { z-index: 5; inset: auto; left: 130px; bottom: 110px; }
.label.right { left: auto; right: 130px; text-align: right; }
.label::after { content: ''; position: absolute; inset: -110px -180px -90px; z-index: -1; background: radial-gradient(farthest-side, rgba(4,6,12,.9), rgba(4,6,12,.72) 55%, transparent); }
.label .bar { display: block; width: 72px; height: 8px; border-radius: 4px; margin-bottom: 26px; background: var(--spark); transform-origin: 0 50%; }
.label.right .bar { margin-left: auto; transform-origin: 100% 50%; }
.label .t { font-size: 100px; font-weight: 900; letter-spacing: -.04em; line-height: 1; text-shadow: 0 8px 50px rgba(0,0,0,.55); }
.label .sub { margin-top: 18px; font-size: 34px; font-weight: 700; color: #fff; text-shadow: 0 2px 18px rgba(0,0,0,.9); }

.wordmark { z-index: 6; display: flex; flex-direction: column; align-items: center; justify-content: flex-end; padding-bottom: 150px; text-align: center; }
.wordmark .name { font-size: 140px; font-weight: 900; letter-spacing: -.04em; line-height: 1; }
.wordmark .c { display: inline-block; }
.wordmark .what { margin-top: 18px; font-size: 38px; font-weight: 700; color: #c8d3e6; }
.wordmark.end { padding-bottom: 110px; }
.chips { display: flex; gap: 16px; margin-top: 36px; }
.chips span { padding: 12px 28px; border-radius: 999px; font-size: 28px; font-weight: 700; letter-spacing: .08em; text-transform: uppercase; border: 2px solid rgba(255,255,255,.22); background: rgba(255,255,255,.06); }
#flash { position: absolute; inset: 0; z-index: 9; background: #fff; opacity: 0; pointer-events: none; }
#fade { position: absolute; inset: 0; z-index: 10; background: #000; opacity: 0; pointer-events: none; }
`

const audio = [
  `<audio id="music" class="clip" src="music.wav" data-start="0" data-duration="${END.toFixed(3)}" data-volume="1" data-fade-out="0.7" data-track-index="10"></audio>`,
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
${html.join('\n')}
<div id="flash"></div>
<div id="fade"></div>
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
mkdirSync(`${HF}stage`)
writeFileSync(`${HF}index.html`, page)
for (const file of files)
  linkSync(file, `${HF}clips/${basename(file)}`)
for (const s of shots)
  linkSync(`${STAGE}${s.file}`, `${HF}stage/${s.file}`)
for (const name of new Set(sfx.map(s => s.name)))
  copyFileSync(`${SFX}${name}.mp3`, `${HF}sfx/${name}.mp3`)
copyFileSync(music.file, `${HF}music.wav`)
writeFileSync(VIDEO.replace(/\.mp4$/, '-credits.txt'), `${music.credit}\n`)
console.log(`${HF}index.html: ${END.toFixed(1)} s, ${files.size} clips, ${shots.length} 3D shots, ${sfx.length} sounds`)
const argv = process.argv.slice(2)
if (argv[0] === 'check' && !argv.includes('--at'))
  argv.push('--at', [...readAt, T(42) + 0.2, T(126)].map(t => t.toFixed(2)).join(','))
hyperframes(HF, VIDEO, argv)

function run(cmd, args) {
  const { status } = spawnSync(cmd, args, { stdio: 'inherit' })
  if (status)
    process.exit(status)
}
