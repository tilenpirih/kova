// The trailer: about a minute cut to its track (sound.mjs's 'trailer'), from the clips tour.mjs, takes.mjs and
// devices.mjs recorded. This file is what both cuts share: the track edited to fit (two bars of its thin opening, the
// build, half of each drop, the dead stop between them, its own ending), the clips, the ways to put them on screen, the
// composition and its render. A cut (cuts/*.mjs) is the film itself, beat by beat:
//   blue       one window on a dark blue ground throughout, a line under it; the themes wiped in light to dark
//   blue-side  blue, but past the drop each feature's name big beside a smaller window
//   journey    one bug from its issue to its release, then what else there is, what it takes to run, and every screen;
//              from journey.mjs's own clips, with its own, longer edit of the track
//   home       the same clips in windows, between a room at night and the same one in the morning (room/), where the
//              server on the shelf becomes the mark
//   node scripts/demo-video/trailer.mjs                   → .work/out/kova-trailer-blue.mp4 (1080p, RES=4k for 4K; 60 fps; CUT=blue-side)
//   node scripts/demo-video/trailer.mjs snapshot --at 17  → any other hyperframes command, on the same project
//   node scripts/demo-video/trailer.mjs check             → contrast, layout and reading time, as each line is fully in
//   python beats.py .work/music/trailer-edit.wav 127      → the edit's downbeats against the cuts (needs beat_this)
import { spawnSync } from 'node:child_process'
import { copyFileSync, existsSync, linkSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { basename } from 'node:path'
import { CLI, hyperframes, installCli, track } from './sound.mjs'

installCli()
const CUT = process.env.CUT ?? 'blue'
const DIR = new URL('.', import.meta.url).pathname
const WORK = `${DIR}.work/`
const OUT = `${WORK}out/`
const HF = `${WORK}trailer-${CUT}/`
const VIDEO = `${OUT}kova-trailer-${CUT}.mp4`
const SFX = `${CLI}node_modules/hyperframes/dist/skills/media-use/audio/assets/sfx/`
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
// Phrases of eight end on a fill: half a drop is its first seven bars and its last. On the edit, in beats (q, four a
// bar): q0–8 thin, q8–36 the bass in, q36–40 the bass out, q40 the drop, q68–72 its fill, q72–76 its decay, q76–88
// silence, q88–92 the rebuild, q92 the second drop, q120–124 its fill, q124 the ending.
const BLUE = [[13, 14], [15, 22], [23, 29], [54, 54], [55, 55], [59, 62], [63, 69], [94, 94], [95, null]]
/** Seconds into the trailer of beat q (four a bar), on the edit's grid. */
const T = q => +(q * BEAT).toFixed(3)
// A cut may have its own edit: `EDIT`, and the beat of its ending. The end card holds a moment after the track's last
// note (it rings out ~2.6 s past the downbeat), then fades out.
const film = await import(`./cuts/${CUT}.mjs`)
const EDIT = film.EDIT ?? BLUE
const END = T(EDIT.reduce((q, [a, b]) => q + (b === null ? 0 : 4 * (b + 1 - a)), 0)) + (film.HOLD ?? 3.8)

function editMusic() {
  const src = track('trailer')
  const out = `${WORK}music/trailer-edit.wav`
  // A few ms of fade at each join: no click, and the grid stays exact (a crossfade would shorten every join).
  // A cut may lift a part (its third number, in dB): the track's thin bars are 15 to 20 dB under its drops.
  const parts = EDIT.map(([a, b, lift = 0], i) => {
    const s = srcBar(a) - 0.01
    const e = b === null ? null : s + (b + 1 - a) * BAR
    return `[0:a]atrim=start=${s.toFixed(3)}${e ? `:end=${e.toFixed(3)}` : ''},asetpts=PTS-STARTPTS,afade=t=in:d=0.004${e ? `,afade=t=out:st=${(e - s - 0.006).toFixed(3)}:d=0.006` : ''}${lift ? `,volume=${lift}dB` : ''}[p${i}]`
  })
  // 4 dB of room for what's lifted, and the effects over it: loudness() sets the level at the end.
  const filter = `${parts.join(';')};${EDIT.map((_, i) => `[p${i}]`).join('')}concat=n=${EDIT.length}:v=0:a=1,volume=-4dB[m]`
  run('ffmpeg', ['-v', 'error', '-y', '-i', src.file, '-filter_complex', filter, '-map', '[m]', '-ar', '48000', out])
  return { file: out, credit: src.credit }
}

// ─── the clips ───

// Only what was recorded: a cut needs one or two of these.
const recorded = (file, none) => existsSync(OUT + file) ? JSON.parse(readFileSync(OUT + file, 'utf8')) : none
// journey and home are journey.mjs's clips alone: the tour has a "review" and a "board" too, of other things.
const OWN = ['journey', 'home'].includes(CUT)
const timeline = OWN ? { clips: [], captions: [] } : recorded('timeline.json', { clips: [], captions: [] })
// devices.mjs's: the same page at three widths in one clip, and where each device's picture is in it. takes.mjs's: one
// thing done in each, with where the cursor went. journey.mjs's: its own takes, stills and devices.
const devices = OWN ? { crop: {}, clips: [] } : recorded('devices/devices.json', { crop: {}, clips: [] })
const takes = recorded(OWN ? 'journey/takes.json' : 'takes/takes.json', { clips: [] })
timeline.clips.push(...devices.clips, ...takes.clips)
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

// ─── what the film is made of ───

const html = []
const js = []
const css = []
const sfx = []
const files = new Set()
let n = 0
const id = p => `${p}${n++}`
/** A sound effect at `at` s; `from` s into it (the end of a riser, say). */
const fx = (name, at, volume = 0.3, from = 0) => sfx.push({ name, at, volume, from })
/** A still or another file of the recordings for the page: its address there. */
function asset(file) {
  files.add(file)
  return `clips/${basename(file)}`
}
const readAt = [] // when each line of text is fully in, for check
const esc = s => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c])
const words = s => s.split(' ').map(w => `<span class="w">${esc(w)}</span>`).join(' ')
/** Shown from a to b (s), hidden before and after. */
const on = (sel, a, b) => js.push(`on('${sel}', ${a}, ${b})`)

/** A clip's page in CSS px: 1440 × 750, unless it was recorded at another width (DEMO_WIDTH). */
const pageOf = clip => clip.page ?? [1440, 750]
/**
 * A framing of the page (1440 × 750 CSS px, or `page`) in a box w × h: [x, y] at the box's centre, zoom 1 = the page
 * just covering it; never past the page's edges.
 */
function frame([x, y, zoom = 1] = [], w = 1920, h = 1080, [pw, ph] = [1440, 750]) {
  const s = Math.max(w / pw, h / ph) * zoom
  return { x: +Math.min(0, Math.max(w - pw * s, w / 2 - (x ?? pw / 2) * s)).toFixed(1), y: +Math.min(0, Math.max(h - ph * s, h / 2 - (y ?? ph / 2) * s)).toFixed(1), scale: +s.toFixed(4) }
}

/** A clip as a <video> from a to b (s), from a moment; the page's own size, for a .cam to frame. */
function video(t0, t1, { clip, cap, after = 0, rate = 1 }) {
  const m = moment(clip, cap, after)
  if (m.t + (t1 - t0) * rate > m.clip.duration + 0.01)
    console.warn(`${clip}: runs past its end at ${m.t.toFixed(1)} s`)
  files.add(m.clip.file)
  return `<video id="${id('v')}" src="clips/${basename(m.clip.file)}" data-start="${t0}" data-duration="${(t1 - t0).toFixed(3)}" data-media-start="${m.t.toFixed(3)}" data-playback-rate="${rate}" muted playsinline></video>`
}

/**
 * A take from beat a to b in a box w × h (full frame unless given), the camera on the cursor as Screen Studio's is:
 * centred on it, smoothed as a hand would steer it; in close for each click (from `lead` s before it, `hold` s after)
 * and while typing, back out over `back` s to show what the click did; never past the page's edges. Each click rings
 * where it lands, with a click's sound. `focus` [x, y]: a fixed point instead of the cursor (a take without one);
 * `aim` [[t, x, y]…]: points to look at from those times (where typing goes, what a click changed), among the cursor's;
 * `way` [[t, x, y]…]: these instead of the cursor's; `close` [[from, to]…]: in close then too (a drag: no clicks). Any recorded clip will do: the tour's have clicks but
 * no cursor. `inline`: returns the box's html for a cut to place (in a window, say) instead of showing it full frame.
 */
function follow(a, b, { take, after = 0, rate = 1, zoom = [1, 1.6], lead = 0.55, hold = 0.35, back = 0.9, w = 1920, h = 1080, look = '', focus, way, aim = [], close = [], sound = 0.35, rings = true, inline = false }) {
  const [t0, t1] = [T(a), T(b)]
  const clip = timeline.clips.find(c => c.name === take)
  if (!clip)
    throw new Error(`no take ${take}`)
  if (after + (t1 - t0) * rate > clip.duration + 0.01)
    console.warn(`${take}: runs past its end at ${after.toFixed(1)} s`)
  const path = way ?? [...(clip.cursor ?? []), ...(clip.cursor?.length ? [] : (clip.clicks ?? []).map(c => [c.t, c.x, c.y])), ...aim].sort((p, q) => p[0] - q[0])
  const [pw, ph] = pageOf(clip)
  if (!path.length)
    path.push([0, pw / 2, ph / 2])
  const at = t => {
    if (focus)
      return focus
    const i = path.findIndex(p => p[0] > t)
    if (i === -1)
      return path.at(-1).slice(1)
    if (i === 0)
      return path[0].slice(1)
    const [p, q] = [path[i - 1], path[i]]
    const k = (t - p[0]) / Math.max(1e-6, q[0] - p[0])
    return [p[1] + (q[1] - p[1]) * k, p[2] + (q[2] - p[2]) * k]
  }
  const smooth = x => x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x)
  // How close at media time t: in for every click and every burst of typing.
  const busy = [...(clip.clicks ?? []).map(c => [c.t, c.t]), ...(clip.keys ?? []).map(k => [k.t, k.t + k.d]), ...close]
  const closeness = t => Math.max(0, ...busy.map(([s, e]) => t < s ? smooth(1 - (s - t) / lead) : t <= e + hold ? 1 : smooth(1 - (t - e - hold) / back)))
  // Simulated from a second before the shot so it starts settled; a frame every 1/30 s.
  const STEP = 1 / 30
  let pos = null
  const keys = []
  for (let t = -1; t <= t1 - t0 + 1e-6; t += STEP) {
    const m = after + Math.max(t, -1) * rate
    const [tx, ty] = at(m)
    const tz = zoom[0] + (zoom[1] - zoom[0]) * closeness(m)
    pos = pos ? pos.map((v, i) => v + ([tx, ty, tz][i] - v) * (1 - Math.exp(-STEP / (i === 2 ? 0.16 : 0.22)))) : [tx, ty, tz]
    if (t >= -1e-6)
      keys.push(frame(pos, w, h, [pw, ph]))
  }
  files.add(clip.file)
  const sid = id('s')
  const local = c => +(t0 + (c.t - after) / rate).toFixed(3)
  const inShot = (clip.clicks ?? []).filter(c => local(c) >= t0 && local(c) < t1 - 0.05)
  const ringHtml = rings ? inShot.map((c, i) => `<i class="ring r${i}" style="left:${c.x}px;top:${c.y}px"></i>`).join('') : ''
  const cam = `<div class="cam" style="width:${pw}px;height:${ph}px"><video id="${id('v')}" src="clips/${basename(clip.file)}" data-start="${t0}" data-duration="${(t1 - t0).toFixed(3)}" data-media-start="${after.toFixed(3)}" data-playback-rate="${rate}" muted playsinline></video>${ringHtml}</div>`
  js.push(`tl.set('#${sid} .cam', ${JSON.stringify(keys[0])}, ${t0})`, `tl.to('#${sid} .cam', { keyframes: ${JSON.stringify(keys.slice(1).map(k => ({ ...k, duration: STEP })))}, ease: 'none' }, ${t0})`)
  inShot.forEach((c, i) => {
    if (rings)
      js.push(`tl.fromTo('#${sid} .r${i}', { scale: 0.2, opacity: 1 }, { scale: 1.6, opacity: 0, duration: 0.55, ease: 'power2.out', immediateRender: false }, ${local(c)})`)
    if (sound)
      fx('click', local(c) - 0.02, sound)
  })
  if (inline)
    return `<div id="${sid}" class="view ${look}" style="width:${w}px;height:${h}px">${cam}</div>`
  html.push(`<div id="${sid}" class="shot follow ${look}">${cam}</div>`)
  on(`#${sid}`, t0, t1)
  return sid
}

/** Big type from beat a to b, each [beat, html] part on its beat, word by word; `cls` places it. */
function type(a, b, parts, cls = '') {
  const tid = id('t')
  html.push(`<div id="${tid}" class="type ${cls}"><div class="box">${parts.map(([, text], i) => `<div class="line p${i}">${text}</div>`).join('')}</div></div>`)
  on(`#${tid}`, T(a), T(b))
  js.push(`tl.fromTo('#${tid} .box', { '--ground': 0 }, { '--ground': 1, duration: 0.3, ease: 'power2.out' }, ${T(a)})`)
  parts.forEach(([at], i) => js.push(`words('#${tid} .p${i} .w', ${T(at) - 0.04})`))
  readAt.push(Math.min(T(parts.at(-1)[0]) + 0.5, T(b) - 0.05))
  return tid
}

/** Kova's name, letter by letter, from beat a to b, and what it is under it (and chips: the end card). */
function wordmark(a, b, what, { chips = [], cls = '' } = {}) {
  const wid = id('k')
  html.push(`<div id="${wid}" class="wordmark ${cls}"><div class="name">${[...'Kova'].map(c => `<span class="c">${c}</span>`).join('')}</div><div class="what">${words(what)}</div>${chips.length ? `<div class="chips">${chips.map(c => `<span>${esc(c)}</span>`).join('')}</div>` : ''}</div>`)
  on(`#${wid}`, T(a), T(b))
  js.push(`tl.fromTo('#${wid} .c', { opacity: 0, y: 30, filter: 'blur(8px)' }, { opacity: 1, y: 0, filter: 'blur(0px)', duration: 0.35, ease: 'expo.out', stagger: 0.06 }, ${T(a) + 0.1})`, `words('#${wid} .what .w', ${T(a) + 0.6})`)
  if (chips.length)
    js.push(`tl.fromTo('#${wid} .chips span', { opacity: 0, y: 14 }, { opacity: 1, y: 0, duration: 0.4, ease: 'expo.out', stagger: 0.08 }, ${T(a) + 1.5})`)
  return wid
}

// ─── the cut ───

film.default({ OUT, T, BEAT, BAR, END, moment, devices, takes, asset, video, frame, follow, type, wordmark, words, esc, on, id, fx, html, js, css, readAt })
// Up from black at the start (unless the cut opens on its first line: that frame is what a player shows before it
// plays), down to it at the end.
if (!film.OPEN)
  js.push(`tl.fromTo('#fade', { opacity: 1 }, { opacity: 0, duration: 0.6, ease: 'power1.out' }, 0)`)
js.push(`tl.fromTo('#fade', { opacity: 0 }, { opacity: 1, duration: 0.7, ease: 'power1.in', immediateRender: false }, ${(END - 0.7).toFixed(3)})`)

// ─── the composition ───

const music = editMusic()

const SCRIPT = `
const tl = gsap.timeline({ paused: true })
// Shown from a to b; hidden by CSS before, so a cold seek to any frame lands right.
const on = (sel, a, b) => { tl.set(sel, { autoAlpha: 1 }, a); tl.set(sel, { autoAlpha: 0 }, b) }
const words = (sel, at) => tl.fromTo(sel, { opacity: 0, filter: 'blur(8px)' }, { opacity: 1, filter: 'blur(0px)', duration: 0.16, ease: 'power2.out', stagger: 0.07 }, at)
// A white flash fading out, held off until its moment (a fromTo shows its start before it otherwise).
const flash = (from, duration, at) => tl.fromTo('#flash', { opacity: from }, { opacity: 0, duration, ease: 'power2.out', immediateRender: false }, at)
${js.join('\n')}
window.__timelines = window.__timelines || {}
window.__timelines.main = tl
`

// What every cut starts from; a cut's css comes after it.
const CSS = `
:root { --ink: #04060c; --blue: #2f6bdb; --spark: #ff8a3d; }
body { margin: 0; background: var(--ink); }
#root { position: relative; width: 1920px; height: 1080px; overflow: hidden; background: var(--ink); color: #fff; font-family: Inter, sans-serif; }
#stage { position: absolute; inset: 0; }

.shot, .type, .wordmark, .layer { position: absolute; inset: 0; visibility: hidden; opacity: 0; }
.shot { overflow: hidden; z-index: 1; }
.shot .cam { position: absolute; left: 0; top: 0; width: 1440px; height: 750px; transform-origin: 0 0; }
.shot video { display: block; width: 100%; height: 100%; }
/* A clip in a box of its own size (follow's inline, a cut's windows), its camera framing the page in it. */
.view { position: relative; overflow: hidden; background: #fff; }
.view .cam { position: absolute; left: 0; top: 0; width: 1440px; height: 750px; transform-origin: 0 0; }
.view video { display: block; width: 100%; height: 100%; }
/* Where a click lands, ringing out: inside the camera, so it moves and scales with the page. */
.ring { position: absolute; width: 64px; height: 64px; margin: -32px 0 0 -32px; border-radius: 50%; border: 5px solid var(--spark); box-shadow: 0 0 0 3px rgba(255,255,255,.7), 0 0 24px rgba(255,138,61,.6); opacity: 0; pointer-events: none; }

.w { display: inline-block; }
/* Type always stands on its own dark ground: a soft pool of ink behind it, whatever is under it. */
.type { z-index: 5; display: flex; padding: 0 150px; }
.type .box { --ground: 0; position: relative; isolation: isolate; align-self: center; }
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
.accent { color: var(--spark); }
.kicker { font-size: 30px; font-weight: 700; letter-spacing: .24em; text-transform: uppercase; color: var(--spark); }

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
  ...sfx.map((s, i) => `<audio id="fx${i}" class="clip" src="sfx/${s.name}${s.from ? `@${s.from}` : ''}.mp3" data-start="${s.at.toFixed(3)}" data-duration="${Math.min(sfxLength[s.name].duration - s.from, END - s.at).toFixed(3)}" data-volume="${s.volume}" data-track-index="${11 + i % 4}"></audio>`),
]

const page = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=1920, height=1080">
<script src="https://cdn.jsdelivr.net/npm/gsap@3.14.2/dist/gsap.min.js"></script>
<style>${CSS}${css.join('\n')}</style>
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
writeFileSync(`${HF}index.html`, page)
for (const file of files)
  linkSync(file, `${HF}clips/${basename(file)}`)
for (const { name, from } of sfx) {
  const out = `${HF}sfx/${name}${from ? `@${from}` : ''}.mp3`
  if (existsSync(out))
    continue
  if (from)
    run('ffmpeg', ['-v', 'error', '-y', '-ss', String(from), '-i', `${SFX}${name}.mp3`, out])
  else
    copyFileSync(`${SFX}${name}.mp3`, out)
}
copyFileSync(music.file, `${HF}music.wav`)
writeFileSync(`${OUT}kova-trailer-credits.txt`, `${music.credit}\n`)
console.log(`${HF}index.html: ${CUT}, ${END.toFixed(1)} s, ${files.size} clips, ${sfx.length} sounds`)
const argv = process.argv.slice(2)
if (argv[0] === 'check' && !argv.includes('--at'))
  argv.push('--at', readAt.map(t => t.toFixed(2)).join(','))
hyperframes(HF, VIDEO, argv)

function run(cmd, args) {
  const { status } = spawnSync(cmd, args, { stdio: 'inherit' })
  if (status)
    process.exit(status)
}
