// The tour composed with HyperFrames (HTML + GSAP, rendered frame by frame in headless Chrome) from the clips tour.mjs
// recorded (after ~/Work/TIM's): each chapter's clips in a browser window on Kova's background, captions under it, a
// card for every chapter, the intro and outro animated from the title cards' text, a progress bar of the chapters.
// The camera travels sideways like pages turned; a narrator reads the captions over a quiet bed of music, clicks and
// keys click (sound.mjs).
//   node scripts/demo-video/pretty.mjs                     → .work/out/kova-tour-hf.mp4 (1080p, RES=4k for 4K; 60 fps)
//   node scripts/demo-video/pretty.mjs snapshot --at 9,40  → any other hyperframes command, on the same project
//   UPTO=4 node scripts/demo-video/pretty.mjs …            → only the first 4 clips, to try a change quickly
//   ZOOM=0                                                  → no zooming in on clicks (ZOOM=1.25: more of it)
//   GPU=0                                                   → encode with x264 on the CPU instead of the GPU
//   MUSIC=track.mp3, MUSIC=0                                → another bed of music, or none
//   NARRATE=0, VOICE=af_heart                               → no narrator, another voice
import { spawnSync } from 'node:child_process'
import { copyFileSync, linkSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { basename, extname } from 'node:path'
import { CLI, hyperframes, installCli, NARRATE, prepareVoice, speak, track, VOICE_AT } from './sound.mjs'

const DIR = new URL('.', import.meta.url).pathname
const OUT = `${DIR}.work/out/`
const HF = `${DIR}.work/hf/`
const FPS = 60
const BUMP = 2.6 // the chapter card between two chapters, at least (s): longer if its name takes longer to say
const BUMP_SAY = 0.5 // its name said from
const XF = 0.4 // crossfade between two clips of one chapter, s
// Who is on screen: lighter than lib.mjs's band colours, these sit on the dark background.
const ROLES = {
  VISITOR: { label: 'Visitor', color: '#94a3b8' },
  ALICE: { label: 'alice · owner', color: '#60a5fa' },
  BOB: { label: 'bob · developer', color: '#fb923c' },
  CAROL: { label: 'carol · developer', color: '#f472b6' },
  MIRA: { label: 'mira · site admin', color: '#a78bfa' },
  TERMINAL: { label: 'terminal', color: '#34d399' },
  KOVA: { label: 'Kova', color: '#94a3b8' },
}

// ─── the new timeline: cards and clips, a chapter card before each chapter, crossfades inside one ───

const VIDEO = process.env.VIDEO ?? `${OUT}kova-tour-hf.mp4`
const timeline = JSON.parse(readFileSync(process.env.TIMELINE ?? `${OUT}timeline.json`, 'utf8'))
const clips = timeline.clips.slice(0, Number(process.env.UPTO ?? Infinity))
installCli()
if (NARRATE)
  await prepareVoice()
// One at a time: each Kokoro takes every core.
const say = async text => NARRATE && text ? speak(text) : null
const chapterName = c => c.title.match(/^\d+ · (.*)$/)?.[1] ?? c.title
const bumps = new Map()
for (const c of timeline.chapters)
  bumps.set(c, Math.max(BUMP, BUMP_SAY + ((await say(chapterName(c)))?.duration ?? 0) + 0.7))
let at = 0
for (const [i, clip] of clips.entries()) {
  clip.at = at
  at += clip.duration
  clip.chapter = timeline.chapters.findLast(c => c.t <= clip.at + 0.01)
  const prev = clips[i - 1]
  clip.start = !prev ? 0 : clip.card ? prev.end + 0.3 : clip.chapter !== prev.chapter ? prev.end + bumps.get(clip.chapter) : prev.end - XF
  clip.end = clip.start + clip.duration
}
const total = clips.at(-1).end

// One window per chapter, with its clips.
const windows = []
for (const clip of clips.filter(c => !c.card)) {
  const w = windows.at(-1)
  if (w?.chapter === clip.chapter)
    w.clips.push(clip)
  else
    windows.push({ chapter: clip.chapter, role: clip.role, clips: [clip] })
}
for (const w of windows) {
  w.start = w.clips[0].start
  w.end = w.clips.at(-1).end
  w.bump = bumps.get(w.chapter)
  w.num = w.chapter.title.match(/^(\d+) · /)?.[1] ?? ''
  w.name = chapterName(w.chapter)
}

// Captions in the new time, each until the next one (a crossfade must not show two).
const captions = []
timeline.captions.forEach((c, i) => {
  const clip = clips.findLast(k => k.at <= c.t + 0.001)
  if (!c.text || !clip || c.t >= clip.at + clip.duration)
    return
  const until = Math.min(timeline.captions[i + 1]?.t ?? Infinity, clip.at + clip.duration)
  captions.push({ text: c.text, role: c.role, start: clip.start + c.t - clip.at, end: clip.start + until - clip.at })
})
captions.forEach((c, i) => c.end = Math.min(c.end, captions[i + 1]?.start ?? Infinity))

// ─── the sound ───

// The narrator: a card's line from 1 s in, a chapter's name on its card, a caption's line as it comes up; never over
// the line before (a recording made before the recorder waited for the voice can be short of time).
const lines = [
  ...clips.filter(c => c.card).map(c => ({ at: c.start + 1, text: c.card.say ?? c.card.title })),
  ...windows.map(w => ({ at: w.start - w.bump + BUMP_SAY, text: w.name })),
  ...captions.map(c => ({ at: c.start + VOICE_AT, text: c.text })),
].sort((a, b) => a.at - b.at)
const voices = []
let voiceFree = 0
for (const line of lines) {
  const voice = await say(line.text)
  if (!voice)
    continue
  voices.push({ ...voice, at: Math.max(line.at, voiceFree), late: Math.max(0, voiceFree - line.at) })
  voiceFree = voices.at(-1).at + voice.duration + 0.15
}
// A line pushed back past its caption means the recording didn't wait for the voice (or a card is too short for its line).
const late = voices.filter(v => v.late > 0.3)
console.log(`voice: ${voices.length} lines, ${late.length} later than their caption by > 0.3 s${late.length ? ` (at most ${Math.max(...late.map(v => v.late)).toFixed(1)} s)` : ''}`)

// Effects from HyperFrames' bundled library (Pixabay's: free to use, no credit needed), under the voice.
const SFX = `${CLI}node_modules/hyperframes/dist/skills/media-use/audio/assets/sfx/`
const sfx = []
const sfxLength = JSON.parse(readFileSync(`${SFX}manifest.json`, 'utf8'))
const fx = (name, at, volume, duration = sfxLength[name].duration) => at >= 0 && at < total && sfx.push({ name, at, volume, duration })
for (const clip of clips) {
  if (clip.card) {
    fx('impact-bass-1', clip.start + 0.35, 0.5) // the logo lands
    ;(clip.card.subtitle ?? '').split('\n').filter(l => /^\d+ · /.test(l)).forEach((_, i) => fx('pop', clip.start + 1.5 + i * 0.18, 0.15))
    continue
  }
  const inClip = t => t >= 0 && t <= clip.duration
  // lib.mjs logs a click 120 ms before it happens, a key 150 ms before.
  for (const c of clip.clicks.filter(c => inClip(c.t)))
    fx('click-soft', clip.start + c.t + 0.12, 0.5)
  for (const k of (clip.keys ?? []).filter(k => inClip(k.t))) {
    if (!k.d)
      fx('key-press', clip.start + k.t + 0.15, 0.3)
    // typing.mp3 is 1.5 s of keys: as many as the text takes, the last one cut short.
    for (let t = 0.1; t < k.d; t += 1.5)
      fx('typing', clip.start + k.t + t, 0.25, Math.min(1.5, k.d - t))
  }
}
for (const w of windows) {
  // Under the voice's level by more than the music swells: they landed about 5 dB under it, loud for a page turning.
  fx('whoosh', w.start - w.bump - 0.6, 0.2) // the page before turns away
  fx('whoosh-short', w.start, 0.14) // this one turns in
}

// The bed (sound.mjs's, MUSIC=track.mp3 for another, MUSIC=0 for none), from the top, again if it ends first: BED under
// the voice, up to BED_UP where nobody speaks for a while (page turns, cards), as a volume lane on each of its clips.
// Measured: the voice reads about -22.5 LUFS, the bed -15: so 18 dB under the voice, 10 dB under it in the pauses.
const BED = 0.055
const BED_UP = 0.13
const bed = process.env.MUSIC === '0' ? null : process.env.MUSIC ? { file: process.env.MUSIC } : track('bed')
const music = []
if (bed) {
  const length = Number(spawnSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', bed.file]).stdout)
  const rests = []
  let quiet = 0
  for (const v of [...voices, { at: total }]) {
    if (v.at - quiet >= 2.5)
      rests.push([quiet, v.at])
    quiet = v.at + (v.duration ?? 0)
  }
  for (let at = 0; at < total; at += length) {
    const duration = Math.min(length, total - at)
    const points = [{ t: 0, v: BED }, ...rests.flatMap(([a, b]) => [[a + 0.2, BED], [a + 1, BED_UP], [b - 0.7, BED_UP], [b - 0.1, BED]])
      .map(([t, v]) => ({ t: +(t - at).toFixed(3), v }))
      .filter(p => p.t > 0 && p.t < duration)]
    music.push({ at, duration, automation: { version: 1, lanes: [{ target: 'volume', points }] } })
  }
}

// Effects that overlap (a click under typing, the outro's pops over its hit) each on a track of its own, from 11: the
// first one free by then.
const trackEnds = []
function freeTrack(at, duration) {
  let t = trackEnds.findIndex(end => end <= at)
  if (t === -1)
    t = trackEnds.push(0) - 1
  trackEnds[t] = at + duration
  return 11 + t
}

function audioHtml(id, src, at, { volume = 1, duration, track, fadeIn, fadeOut, automation }) {
  return `<audio id="${id}" class="clip" src="${src}" data-start="${at.toFixed(3)}"${
    duration ? ` data-duration="${duration.toFixed(3)}"` : ''} data-volume="${volume}" data-track-index="${track}"${fadeIn ? ` data-fade-in="${fadeIn}"` : ''}${fadeOut ? ` data-fade-out="${fadeOut}"` : ''}${
    automation ? ` data-automation="${JSON.stringify(automation).replaceAll('"', '&quot;')}"` : ''}></audio>`
}
const soundHtml = [
  ...voices.map((v, i) => audioHtml(`vo-${i}`, `voice/${basename(v.file)}`, v.at, { duration: v.duration, track: 10 })),
  ...sfx.toSorted((a, b) => a.at - b.at).map((s, i) => audioHtml(`sfx-${i}`, `sfx/${s.name}.mp3`, s.at, { volume: s.volume, duration: s.duration, track: freeTrack(s.at, s.duration) })),
  ...music.map((m, i) => audioHtml(`music-${i}`, `music${extname(bed.file)}`, m.at, { duration: m.duration, track: 20, automation: m.automation, fadeIn: i ? 0 : 2, fadeOut: i === music.length - 1 ? 4 : 0 })),
].join('\n')

// Zoom on clicks, now and then: zooming on every click (and panning after the next) made the tour restless. A gentle
// zoom (the page's 1440 × 750 px shown at 1600 × 833) on a click the page then stays on a while, never within
// COOLDOWN of the last one, never panning: a click outside the zoomed view zooms out first. Keyframes in composition
// time, each move a tween from the state before it to the one after it (cold seeks render any frame alone).
const Z = Number(process.env.ZOOM ?? 1.15)
const COOLDOWN = 18 // s between one zoom ending and the next starting
const SW = 1600
const SH = 833
const K = SW / 1440
// When the next zoom may start, in composition time: across clips, which are composed in order.
let zoomFree = -Infinity
function zoomKeys(clip) {
  if (!Z || Z <= 1 || !clip.clicks?.length)
    return []
  const at = s => Math.max(clip.start + XF + 0.05, Math.min(clip.end, clip.start + s))
  const view = (x, y, s) => ({ s, x: Math.min(0, Math.max(SW - SW * s, SW / 2 - x * K * s)), y: Math.min(0, Math.max(SH - SH * s, SH / 2 - y * K * s)) })
  const keys = [{ t: clip.start, ...view(0, 0, 1) }]
  const move = (from, to, state) => {
    if (to - from > 0.15 && from >= keys.at(-1).t)
      keys.push({ t0: from, t: to, ...state })
  }
  const clicks = clip.clicks.filter(c => c.t >= 0 && c.t <= clip.duration)
  let zoomed = null // the click zoomed in on
  const out = t => {
    move(at(t), at(t + 0.8), view(0, 0, 1))
    zoomFree = clip.start + t + 0.8 + COOLDOWN
    zoomed = null
  }
  clicks.forEach((c, i) => {
    const next = clicks[i + 1]
    // In the zoomed view, if it's near the one zoomed on: stay. Elsewhere: back out, no chasing.
    if (zoomed && Math.abs(c.x - zoomed.x) < 1440 / Z / 2.4 && Math.abs(c.y - zoomed.y) < 750 / Z / 2.4)
      return
    if (zoomed)
      out(Math.max(zoomed.t + 0.8, c.t - 0.9))
    // Worth it only where the page then stays a moment.
    if (clip.start + c.t - 0.8 >= zoomFree && (!next || next.t - c.t > 3)) {
      move(at(c.t - 0.8), at(c.t - 0.1), view(c.x, c.y, Z))
      zoomed = c
    }
  })
  if (zoomed)
    out(Math.min(zoomed.t + 2.4, clip.duration - 0.8))
  if (keys.at(-1).s !== 1)
    move(clip.end - 0.7, clip.end - 0.05, view(0, 0, 1))
  return keys.slice(1).map((k, i) => ({ ...k, from: keys[i] }))
}

// ─── the composition ───

const esc = s => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c])
const words = s => esc(s).split(' ').map(w => `<span class="word">${w}</span>`).join(' ')
const time = (a, b) => `data-start="${a.toFixed(3)}" data-duration="${(b - a).toFixed(3)}"`
const chip = role => `<span class="chip" style="--role:${(ROLES[role] ?? ROLES.KOVA).color}">${esc((ROLES[role] ?? ROLES.KOVA).label)}</span>`
const pad = n => n.padStart(2, '0')
const LOGO = readFileSync(new URL('../../docs/kova.svg', import.meta.url), 'utf8').replace('<svg ', '<svg class="mark" ')

// A title card from tour.mjs's text: "5 · text" lines become a numbered list, others a note.
function cardHtml(clip, id) {
  return `<div id="${id}" class="clip card" ${time(clip.start, clip.end)}><div class="inner">
  ${LOGO}
  <div class="kicker">${esc(clip.card.kicker ?? '')}</div>
  <h1>${words(clip.card.title)}</h1>
  ${(clip.card.subtitle ?? '').replace(/\n(?!\d+ · )/g, ' ').split('\n').map(line => {
    const item = line.match(/^(\d+) · (.*)$/)
    return item ? `<div class="item"><b>${item[1]}</b><span>${esc(item[2])}</span></div>` : `<p class="note">${esc(line)}</p>`
  }).join('\n')}
</div></div>`
}

function windowHtml(w, i) {
  return `<div id="win-${i}" class="win" data-in="${w.start.toFixed(3)}" data-out="${w.end.toFixed(3)}" style="--role:${(ROLES[w.role] ?? ROLES.KOVA).color}">
  <div class="glow"></div>
  <div class="frame">
    <div class="bar"><i style="background:#ff5f57"></i><i style="background:#febc2e"></i><i style="background:#28c840"></i>
      <div class="tab">Kova</div>${w.clips.map(c => `<span class="who" data-in="${c.start.toFixed(3)}" data-out="${c.end.toFixed(3)}">${chip(c.role)}</span>`).join('')}</div>
    <div class="screen">${w.clips.map(clip => {
      const n = clips.indexOf(clip)
      const zoom = zoomKeys(clip).map(k => [k.t0, k.t, k.from.x, k.from.y, k.from.s, k.x, k.y, k.s].map(v => +v.toFixed(3)))
      return `<div id="shot-${n}" class="shot" data-in="${clip.start.toFixed(3)}" data-zoom='${JSON.stringify(zoom)}'><video id="v-${n}" src="clips/${basename(clip.file)}" ${time(clip.start, clip.end)} muted playsinline></video></div>`
    }).join('')}</div>
  </div>
  <div class="chap"><b>${pad(w.num)}</b><span>${esc(w.name)}</span></div>
</div>`
}

// Gone as the chapter's window starts to swing in: the two crossing showed both, ghosted, at once.
function bumpHtml(w, i) {
  return `<div id="bump-${i}" class="clip bump" ${time(w.start - w.bump - 0.1, w.start)}><div class="inner">
  <div class="num">${pad(w.num)}</div><div class="rule"></div><h2>${words(w.name)}</h2>${chip(w.role)}
</div></div>`
}

const outro = clips.at(-1).card ? clips.at(-1) : null
const progressHtml = windows.length === 0
  ? ''
  : `<div id="progress" class="clip progress" ${time(windows[0].start - windows[0].bump - 0.1, outro?.start ?? total)}>${windows.map(w => {
    const from = w.start - w.bump
    return `<div class="seg" style="flex:${(w.end - from).toFixed(3)} 1 0"><div class="fill" data-at="${from.toFixed(3)}" data-len="${(w.end - from).toFixed(3)}"></div></div>`
  }).join('')}</div>`

// The camera's sideways travel, as the dots behind everything show it (the near ones move further): a long pan at
// every page turn, still while a chapter plays (a constant drift read as the page sliding off). Absolute positions:
// any frame renders alone.
const PAN = 420 // px at every turn, a multiple of both grids'
const pan = []
let panX = 0
function panTo(t0, t1, by, ease) {
  pan.push([+t0.toFixed(3), +t1.toFixed(3), panX, panX + by, ease])
  panX += by
}
for (const w of windows) {
  panTo(w.start - w.bump - 0.6, w.start + 1, -PAN, 'power2.inOut')
}

// Every reveal states its end (opacity 1) and every exit its start: a render worker seeks straight to any frame.
const SCRIPT = `
const tl = gsap.timeline({ paused: true })
const span = el => [+el.dataset.start, +el.dataset.start + +el.dataset.duration]
const $ = (el, s) => [...el.querySelectorAll(s)]
const shown = { autoAlpha: 1, x: 0, y: 0, scale: 1, rotation: 0, rotationY: 0 }
gsap.set('.win, .frame', { transformPerspective: 2400 })
const enter = (targets, from, at, vars = {}) => targets.length && tl.fromTo(targets, { autoAlpha: 0, ...from }, { ...shown, duration: 0.6, ease: 'power3.out', ...vars }, at)
const leave = (targets, to, at, duration = 0.45) => targets.length && tl.fromTo(targets, shown, { autoAlpha: 0, ...to, duration, ease: 'power2.in', immediateRender: false }, at - duration)

for (const el of $(document, '.card')) {
  const [a, b] = span(el)
  enter($(el, '.mark'), { scale: 0.6, rotation: -12 }, a + 0.15, { duration: 0.8, ease: 'back.out(1.8)' })
  enter($(el, '.kicker'), { y: 20 }, a + 0.6)
  enter($(el, 'h1 .word'), { y: 50 }, a + 0.8, { stagger: 0.06 })
  enter($(el, '.item'), { x: 90 }, a + 1.5, { stagger: 0.18 })
  enter($(el, '.note'), { y: 16 }, a + 2.2, { stagger: 0.3 })
  leave($(el, '.inner'), { x: -300 }, b, 0.5)
}
// A window and its clips aren't timed elements: only the <video>s are, GSAP shows and hides the rest. Each window a
// page turned: in from the right, out to the left, swung in 3D.
for (const el of $(document, '.win')) {
  const [a, b] = [+el.dataset.in, +el.dataset.out]
  enter($(el, '.frame'), { x: 760, rotationY: -38, scale: 0.86 }, a, { duration: 1.1 })
  enter($(el, '.glow'), {}, a, { duration: 1.2, ease: 'power1.out' })
  enter($(el, '.chap'), { x: 120 }, a + 0.3)
  leave($(el, '.frame'), { x: -760, rotationY: 38, scale: 0.86 }, b, 0.6)
  leave($(el, '.glow, .chap'), { x: -200 }, b)
}
// Who's on screen, per clip (one chapter can change people).
for (const el of $(document, '.who')) {
  const [a, b] = [+el.dataset.in, +el.dataset.out]
  tl.fromTo(el, { autoAlpha: 0 }, { autoAlpha: 1, duration: ${XF}, ease: 'none' }, a)
  tl.fromTo(el, { autoAlpha: 1 }, { autoAlpha: 0, duration: 0.01, ease: 'none', immediateRender: false }, b - 0.01)
}
for (const el of $(document, '.shot + .shot'))
  enter([el], {}, +el.dataset.in, { duration: ${XF}, ease: 'none' })
for (const el of $(document, '.shot')) {
  for (const [t0, t1, x0, y0, s0, x1, y1, s1] of JSON.parse(el.dataset.zoom || '[]'))
    tl.fromTo(el, { x: x0, y: y0, scale: s0 }, { x: x1, y: y1, scale: s1, duration: t1 - t0, ease: 'power2.inOut', immediateRender: false }, t0)
}
for (const el of $(document, '.cap')) {
  const [a, b] = span(el)
  enter([el], { y: 18 }, a, { duration: 0.4 })
  leave([el], { y: -8 }, b, 0.2)
}
for (const el of $(document, '.bump')) {
  const [a, b] = span(el)
  enter($(el, '.num'), { x: 160 }, a + 0.1, { duration: 0.8 })
  tl.fromTo($(el, '.rule'), { scaleX: 0 }, { scaleX: 1, duration: 0.6, ease: 'power2.inOut' }, a + 0.25)
  enter($(el, '.word'), { x: 60 }, a + 0.3, { stagger: 0.03, duration: 0.6 })
  enter($(el, '.chip'), { scale: 0.8 }, a + 0.6, { duration: 0.5, ease: 'back.out(2)' })
  leave($(el, '.inner'), { x: -260 }, b)
}
for (const el of $(document, '.progress')) {
  const [a, b] = span(el)
  enter([el], {}, a)
  leave([el], {}, b)
}
for (const el of $(document, '.fill'))
  tl.fromTo(el, { scaleX: 0 }, { scaleX: 1, duration: +el.dataset.len, ease: 'none' }, +el.dataset.at)
for (const [t0, t1, x0, x1, ease] of ${JSON.stringify(pan)})
  tl.fromTo('#dots', { backgroundPosition: x0 / 2 + 'px 0px, ' + x0 + 'px 0px' }, { backgroundPosition: x1 / 2 + 'px 0px, ' + x1 + 'px 0px', duration: t1 - t0, ease, immediateRender: false }, t0)
// The background drifts, slowly.
$(document, '.blob').forEach((el, i) => {
  const period = 23 + i * 7
  tl.fromTo(el, { x: 0, y: 0 }, { x: [160, -140, 120][i], y: [90, -110, -80][i], duration: period, ease: 'sine.inOut', repeat: Math.max(0, Math.floor(${total.toFixed(3)} / period) - 1), yoyo: true }, 0)
})
window.__timelines = window.__timelines || {}
window.__timelines.main = tl
`

const CSS = `
@font-face { font-family: Inter; src: url(fonts/Inter-Regular.ttf); font-weight: 400; }
@font-face { font-family: Inter; src: url(fonts/Inter-Bold.ttf); font-weight: 700; }
:root { --ink: #0a1020; --blue: #2f6bdb; --spark: #ff8a3d; --sky: #7fb0ff; }
body { margin: 0; background: var(--ink); }
#root { position: relative; width: 1920px; height: 1080px; overflow: hidden; isolation: isolate; background: var(--ink); color: #fff; font-family: Inter, sans-serif; }
.clip { position: absolute; inset: 0; }

#bg { position: absolute; inset: 0; background: radial-gradient(120% 90% at 50% 0%, #132447 0%, var(--ink) 65%); }
#dots { position: absolute; inset: 0; background: radial-gradient(rgba(255,255,255,.05) 1px, transparent 1.5px) 0 0 / 28px 28px,
  radial-gradient(rgba(255,255,255,.07) 1.5px, transparent 2.2px) 0 0 / 84px 84px; }
.blob { position: absolute; border-radius: 50%; }
.b1 { width: 1200px; height: 1200px; left: -380px; top: -520px; background: radial-gradient(closest-side, rgba(47,107,219,.55), transparent); }
.b2 { width: 1300px; height: 1300px; right: -460px; bottom: -620px; background: radial-gradient(closest-side, rgba(47,107,219,.45), transparent); }
.b3 { width: 760px; height: 760px; left: 820px; top: 520px; background: radial-gradient(closest-side, rgba(255,138,61,.14), transparent); }

.chip { display: inline-flex; align-items: center; gap: 10px; width: max-content; padding: 9px 18px; border-radius: 999px; font-size: 17px; font-weight: 700; letter-spacing: .12em; text-transform: uppercase;
  background: color-mix(in srgb, var(--role) 18%, transparent); border: 1.5px solid color-mix(in srgb, var(--role) 55%, transparent); }
.chip::before { content: ''; width: 10px; height: 10px; border-radius: 50%; background: var(--role); }

.card .inner, .bump .inner { position: absolute; inset: 0; display: flex; flex-direction: column; justify-content: center; padding: 0 240px; }
.mark { width: 112px; height: 112px; margin-bottom: 44px; overflow: visible; }
.kicker { font-size: 20px; font-weight: 700; letter-spacing: .2em; text-transform: uppercase; color: var(--spark); }
h1 { font-size: 80px; line-height: 1.06; letter-spacing: -.035em; margin: 22px 0 0; max-width: 1400px; text-wrap: balance; }
.word { display: inline-block; }
.note { font-size: 28px; line-height: 1.5; color: #9fb0c9; max-width: 1300px; margin: 36px 0 0; }
.note + .note { margin-top: 10px; }
.item { display: flex; align-items: center; gap: 24px; margin-top: 22px; font-size: 30px; color: #e2e8f0; }
h1 + .item { margin-top: 50px; }
.item b { flex: none; display: grid; place-items: center; width: 56px; height: 56px; border-radius: 16px; font-size: 26px;
  background: var(--blue); box-shadow: inset 0 0 0 1.5px rgba(255,255,255,.18); }

.win, .shot { position: absolute; inset: 0; }
.shot { transform-origin: 0 0; }
.screen { overflow: hidden; }
.win > * { visibility: hidden; opacity: 0; }
.glow { position: absolute; left: 60px; right: 60px; top: -80px; height: 1100px; background: radial-gradient(50% 45% at 50% 45%, color-mix(in srgb, var(--role) 28%, transparent), transparent); }
.frame { position: absolute; left: 160px; top: 28px; width: 1600px; border-radius: 14px; overflow: hidden; background: #fff;
  box-shadow: 0 50px 100px -30px rgba(0,0,0,.7), 0 0 0 1px rgba(255,255,255,.12); }
.bar { position: relative; display: flex; align-items: center; gap: 8px; height: 40px; padding: 0 14px 0 18px; background: #e3e5ec; color: #1a1c1f; font-size: 14px; }
.bar > i { width: 12px; height: 12px; border-radius: 50%; }
.tab { align-self: flex-end; display: flex; align-items: center; gap: 9px; height: 32px; margin-left: 22px; padding: 0 18px; border-radius: 10px 10px 0 0; background: #f9f9fd; font-weight: 700; }
.tab::before { content: ""; width: 17px; height: 17px; background: url(favicon.svg) center / contain no-repeat; }
.who { position: absolute; right: 14px; top: 7px; visibility: hidden; opacity: 0; }
.bar .chip { padding: 4px 12px; gap: 7px; font-size: 11px; color: #1a1c1f; background: color-mix(in srgb, var(--role) 25%, #fff); border-color: color-mix(in srgb, var(--role) 70%, #000); }
.bar .chip::before { width: 7px; height: 7px; background: color-mix(in srgb, var(--role) 70%, #000); }
.screen { position: relative; height: 833px; background: #f9f9fd; }
.shot video { display: block; width: 100%; height: 100%; object-fit: cover; }
.chap { position: absolute; left: 160px; top: 918px; display: flex; gap: 14px; font-size: 16px; font-weight: 700; letter-spacing: .14em; text-transform: uppercase; color: #94a3b8; }
.chap b { color: var(--spark); }
.cap { inset: auto; left: 160px; top: 948px; width: 1600px; font-size: 30px; line-height: 1.32; color: #f1f5f9; }

.num { font-size: 210px; font-weight: 700; line-height: .9; letter-spacing: -.05em; width: max-content;
  background: linear-gradient(135deg, var(--sky), var(--blue) 55%, #8b5cf6); -webkit-background-clip: text; background-clip: text; color: transparent; }
.rule { width: 150px; height: 6px; margin: 34px 0 34px; border-radius: 3px; background: var(--spark); transform-origin: 0 50%; }
h2 { font-size: 66px; line-height: 1.1; letter-spacing: -.025em; margin: 0 0 40px; max-width: 1400px; text-wrap: balance; }

.progress { inset: auto; left: 160px; top: 1056px; width: 1600px; height: 4px; display: flex; gap: 6px; }
.seg { overflow: hidden; border-radius: 2px; background: rgba(255,255,255,.13); }
.fill { height: 100%; transform-origin: 0 50%; transform: scaleX(0); background: linear-gradient(90deg, var(--sky), var(--spark)); }
`

const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=1920, height=1080">
<script src="https://cdn.jsdelivr.net/npm/gsap@3.14.2/dist/gsap.min.js"></script>
<style>${CSS}</style>
</head>
<body>
<div id="root" data-composition-id="main" data-start="0" data-duration="${total.toFixed(3)}" data-fps="${FPS}" data-width="1920" data-height="1080">
<div id="bg"><div class="blob b1"></div><div class="blob b2"></div><div class="blob b3"></div><div id="dots"></div></div>
${clips.filter(c => c.card).map((c, i) => cardHtml(c, `card-${i}`)).join('\n')}
${windows.map(bumpHtml).join('\n')}
${windows.map(windowHtml).join('\n')}
${captions.map((c, i) => `<div id="cap-${i}" class="clip cap" ${time(c.start, c.end)}>${esc(c.text)}</div>`).join('\n')}
${progressHtml}
${soundHtml}
</div>
<script>${SCRIPT}</script>
</body>
</html>
`

rmSync(HF, { recursive: true, force: true })
mkdirSync(`${HF}clips`, { recursive: true })
mkdirSync(`${HF}fonts`)
writeFileSync(`${HF}index.html`, html)
// Hard links: the CLI serves the project folder, and the clips stay where tour.mjs left them.
for (const clip of clips.filter(c => !c.card))
  linkSync(clip.file, `${HF}clips/${basename(clip.file)}`)
for (const font of ['Inter-Regular.ttf', 'Inter-Bold.ttf'])
  copyFileSync(new URL(`./fonts/${font}`, import.meta.url), `${HF}fonts/${font}`)
copyFileSync(new URL('../../docs/kova.svg', import.meta.url), `${HF}favicon.svg`)
mkdirSync(`${HF}voice`)
for (const v of new Set(voices.map(v => v.file)))
  linkSync(v, `${HF}voice/${basename(v)}`)
mkdirSync(`${HF}sfx`)
for (const name of new Set(sfx.map(s => s.name)))
  copyFileSync(`${SFX}${name}.mp3`, `${HF}sfx/${name}.mp3`)
if (bed)
  copyFileSync(bed.file, `${HF}music${extname(bed.file)}`)
console.log(`${HF}index.html: ${clips.length} clips, ${windows.length} chapters, ${captions.length} captions, ${voices.length} lines said, ${sfx.length} sounds, ${total.toFixed(1)} s`)
// The chapter cards moved every chapter: its own list (YouTube takes it as the description's chapters).
const stamp = s => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`
const toc = [...clips.filter(c => c.card).map(c => [c.start, c.chapter.title]), ...windows.map(w => [w.start - w.bump, w.chapter.title])]
writeFileSync(VIDEO.replace(/\.mp4$/, '-chapters.txt'), `${toc.sort((a, b) => a[0] - b[0]).map(([t, title]) => `${stamp(Math.max(0, t))} ${title}`).join('\n')}\n${bed?.credit ? `\n${bed.credit}\n` : ''}`)

hyperframes(HF, VIDEO, process.argv.slice(2))
