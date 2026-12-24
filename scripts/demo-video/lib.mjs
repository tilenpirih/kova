// Tour video recorder (after ~/Work/TIM's): Playwright drives the app, CDP screencast frames go straight into ffmpeg
// (H.264, crisp text), a fake cursor shows where clicks land, keys pressed show as keycaps, and captions are drawn in a
// band under the page at the end. pretty.mjs composes the nicer film from the same clips.
import { Buffer } from 'node:buffer'
import { spawn } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { chromium } from 'playwright-core'
import { NARRATE, prepareVoice, speak, VOICE_AT } from './sound.mjs'

export const BASE = process.env.DEMO_BASE ?? 'http://localhost:3003'
export const OUT = process.env.DEMO_OUT ?? new URL('./.work/out/', import.meta.url).pathname
// 60, not 25: scrolling and transitions at 25 fps move in visible steps.
const FPS = 60
// The page renders at 1440 × 750 CSS px in a browser of device scale 2: recorded at 2880 × 1500 px, so small text stays
// sharp in pretty.mjs's 4K film. The screencast ignores an emulated device scale, hence --force-device-scale-factor.
// DEMO_WIDTH: a narrower page at the same 2880 px, so everything on it is bigger (the trailer's close shots: 1200).
const WIDTH = Number(process.env.DEMO_WIDTH ?? 1440)
export const VIEWPORT = { width: WIDTH, height: Math.round(WIDTH / 1.92) }
const DPR = 2880 / WIDTH
const W = VIEWPORT.width * DPR
const H = VIEWPORT.height * DPR
const PW = 1920
const PH = 1000
const BAND = 80
// DRY=1: nothing recorded, no waiting for the viewer or the voice: whether every step still finds what it clicks, in a
// tenth of the time.
export const DRY = process.env.DRY === '1'
export const FONTS = new URL('./fonts', import.meta.url).pathname

mkdirSync(OUT, { recursive: true })
export const sleep = ms => new Promise(r => setTimeout(r, ms))

export async function launch() {
  if (NARRATE && !DRY)
    await prepareVoice()
  // Playwright's Chromium if installed (`pnpm exec playwright-core install chromium`), else DEMO_CHROMIUM or the system's.
  const own = chromium.executablePath()
  const system = ['/usr/bin/chromium', '/usr/bin/chromium-browser', '/usr/bin/google-chrome-stable'].find(p => existsSync(p))
  return chromium.launch({
    executablePath: process.env.DEMO_CHROMIUM || (existsSync(own) ? undefined : system),
    // The machine's GPU: software rendering drew heavy pages at 30–40 fps at device scale 2.
    args: ['--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=gl', '--enable-unsafe-swiftshader', `--force-device-scale-factor=${DPR}`, `--window-size=${VIEWPORT.width},${VIEWPORT.height}`],
  })
}

/** Sizes the page's window so its viewport is exactly VIEWPORT (the window's own bars take some of --window-size). */
async function fitWindow(page) {
  const cdp = await page.context().newCDPSession(page)
  const measure = () => page.evaluate(() => [innerWidth, innerHeight, devicePixelRatio])
  let size = await measure()
  const { windowId, bounds: { width, height } } = await cdp.send('Browser.getWindowForTarget')
  const bounds = { width, height }
  // More than once: at a broken scale the bars aren't whole pixels, and the first try can miss by one. Counted from what
  // was asked for last: what the browser reports back is rounded too.
  for (let i = 0; i < 6 && (size[0] !== VIEWPORT.width || size[1] !== VIEWPORT.height); i++) {
    bounds.width += VIEWPORT.width - size[0]
    bounds.height += VIEWPORT.height - size[1]
    await cdp.send('Browser.setWindowBounds', { windowId, bounds })
    const was = size.join()
    for (let j = 0; j < 20 && size.join() === was; j++) {
      await sleep(50)
      size = await measure()
    }
  }
  await cdp.detach()
  if (size[0] !== VIEWPORT.width || size[1] !== VIEWPORT.height || Math.abs(size[2] - DPR) > 0.001)
    throw new Error(`the page is ${size.join(' × ')}, not ${VIEWPORT.width} × ${VIEWPORT.height} × ${DPR}`)
}

// ─── in-page cursor and keycaps ───

export function overlay() {
  if (window.top !== window)
    return
  // An about:blank page (the title cards) may not use sessionStorage.
  const store = {
    get: k => {
      try {
        return sessionStorage.getItem(k)
      }
      catch {
        return null
      }
    },
    set: (k, v) => {
      try {
        sessionStorage.setItem(k, v)
      }
      catch {}
    },
  }
  function install() {
    if (document.getElementById('__demo'))
      return
    const style = document.createElement('style')
    style.textContent = `
      #__demo { position: fixed; inset: 0; pointer-events: none; z-index: 2147483647; }
      #__demo .cursor { position: absolute; left: 0; top: 0; width: 26px; height: 26px; will-change: transform; filter: drop-shadow(0 1px 2px rgba(0,0,0,.35)); }
      #__demo .ripple { position: absolute; width: 36px; height: 36px; margin: -18px 0 0 -18px; border-radius: 50%;
        background: rgba(255, 138, 61, .5); border: 2px solid rgba(255, 110, 20, .9); animation: __ripple .5s ease-out forwards; }
      #__demo .keys { position: absolute; left: 50%; bottom: 36px; transform: translateX(-50%); display: flex; gap: 8px; padding: 10px 14px;
        border-radius: 14px; background: rgba(15, 23, 42, .86); box-shadow: 0 10px 30px rgba(0,0,0,.3); animation: __keys .18s ease-out; }
      #__demo .keys kbd { min-width: 22px; padding: 6px 12px; border-radius: 8px; background: #f8fafc; color: #0f172a; text-align: center;
        font: 600 18px/1.2 Inter, system-ui, sans-serif; box-shadow: inset 0 -3px 0 #cbd5e1; }
      @keyframes __ripple { from { transform: scale(.3); opacity: 1 } to { transform: scale(1.5); opacity: 0 } }
      @keyframes __keys { from { transform: translate(-50%, 12px); opacity: 0 } }`
    // No red squiggles under names the browser's dictionary doesn't know.
    document.documentElement.spellcheck = false
    const root = document.createElement('div')
    root.id = '__demo'
    root.innerHTML = '<svg class="cursor" viewBox="0 0 24 24"><path d="M4 2.5v17.2l4.3-4.1 2.9 6.6 3-1.3-2.9-6.5h6z" fill="#fff" stroke="#111" stroke-width="1.5" stroke-linejoin="round"/></svg>'
    document.body.append(style, root)
    const cursor = root.firstChild
    const move = (x, y) => cursor.style.transform = `translate(${x - 4}px, ${y - 2.5}px)`
    const [x, y] = (store.get('__xy') ?? '700,400').split(',').map(Number)
    move(x, y)
    addEventListener('mousemove', e => {
      move(e.clientX, e.clientY)
      store.set('__xy', `${e.clientX},${e.clientY}`)
    }, true)
    addEventListener('mousedown', e => {
      const ripple = document.createElement('div')
      ripple.className = 'ripple'
      ripple.style.left = `${e.clientX}px`
      ripple.style.top = `${e.clientY}px`
      root.insertBefore(ripple, cursor)
      setTimeout(() => ripple.remove(), 600)
    }, true)
    let timer
    window.__demoKeys = keys => {
      root.querySelector('.keys')?.remove()
      clearTimeout(timer)
      const box = document.createElement('div')
      box.className = 'keys'
      box.innerHTML = keys.map(k => `<kbd>${k}</kbd>`).join('')
      root.insertBefore(box, cursor)
      timer = setTimeout(() => box.remove(), 1400)
    }
  }
  if (document.body)
    install()
  else
    document.addEventListener('DOMContentLoaded', install)
}

// ─── recording ───

async function startRecording(page, file) {
  if (DRY)
    return { now: () => 0, pause() {}, resume() {}, stop: async () => 0 }
  const cdp = await page.context().newCDPSession(page)
  // 4:4:4: full colour detail (blue links on white lose their edges at 4:2:0). out_range: JPEG frames are full range.
  const ff = spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-c:v', 'mjpeg', '-framerate', String(FPS), '-i', 'pipe:0', '-vf', `scale=${W}:${H}:flags=lanczos:out_range=tv,setsar=1`, '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '8', '-pix_fmt', 'yuv444p', '-r', String(FPS), file], { stdio: ['pipe', 'inherit', 'inherit'] })
  let last = null
  let t0 = null
  let written = 0
  let pausedAt = null
  let firstFrame
  const started = new Promise(resolve => firstFrame = resolve)
  const write = upTo => {
    for (; written < upTo; written++)
      ff.stdin.write(last)
  }
  cdp.on('Page.screencastFrame', ({ data, metadata, sessionId }) => {
    cdp.send('Page.screencastFrameAck', { sessionId }).catch(() => {})
    const t = metadata.timestamp ?? Date.now() / 1000
    t0 ??= t
    firstFrame()
    // While paused only the picture is kept: the clip goes on from it when the recording resumes.
    if (last && pausedAt == null)
      write(Math.round((t - t0) * FPS))
    last = Buffer.from(data, 'base64')
  })
  await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 100, maxWidth: W, maxHeight: H, everyNthFrame: 1 })
  await Promise.race([started, sleep(2000)])
  return {
    /** Seconds into this clip. */
    now: () => t0 == null ? 0 : (pausedAt ?? Date.now() / 1000) - t0,
    pause() {
      pausedAt = Date.now() / 1000
      if (last)
        write(Math.round((pausedAt - t0) * FPS))
    },
    /** The time paused doesn't count: the clip jumps from the pause to now. */
    resume() {
      t0 += Date.now() / 1000 - pausedAt
      pausedAt = null
    },
    async stop() {
      await cdp.send('Page.stopScreencast').catch(() => {})
      if (last)
        write(Math.round((Date.now() / 1000 - t0) * FPS) + 1)
      ff.stdin.end()
      await new Promise(r => ff.on('close', r))
      await cdp.detach().catch(() => {})
      return written / FPS
    },
  }
}

// ─── scenes ───

const clips = []
const captions = []
const chapters = []
let offset = 0
// After every scene that worked: what a run with RESUME=1 (and FROM=<the scene that failed>) carries on from. The data
// must still be as it was then (env.sh save / load, or the server left as the failure left it).
const PROGRESS = join(OUT, 'progress.json')
if (process.env.RESUME && existsSync(PROGRESS)) {
  const p = JSON.parse(readFileSync(PROGRESS, 'utf8'))
  // Up to the scene recorded again: its clips and later ones are made anew.
  const keep = process.env.FROM ? p.clips.findIndex(c => c.scene === process.env.FROM) : -1
  const cut = keep === -1 ? p.clips.length : keep
  clips.push(...p.clips.slice(0, cut))
  offset = clips.reduce((s, c) => s + c.duration, 0)
  captions.push(...p.captions.filter(c => c.t < offset))
  chapters.push(...p.chapters.filter(c => c.t < offset))
  console.log(`resuming after ${clips.length} clips (${offset.toFixed(1)} s)`)
}
else if (!DRY) {
  rmSync(PROGRESS, { force: true })
}
const saveProgress = () => DRY || writeFileSync(PROGRESS, JSON.stringify({ clips, captions, chapters, offset }))

/** Which scene of tour.mjs is recording: a resumed run drops its old clips. */
let currentScene = ''
export const setScene = name => currentScene = name

/** A chapter for the band's top line and the chapter list. */
export function chapter(title) {
  chapters.push({ t: offset, title })
}

/**
 * One clip: a fresh browser context for `role` (cookies from `state` if saved), on page `start`, recorded from the
 * first frame until `run` returns. The context's cookies are saved back to `state`.
 */
export async function scene(browser, { name, role, state, start, setup, context }, run) {
  const ctx = await browser.newContext({
    viewport: null,
    locale: 'en-GB',
    timezoneId: 'Europe/Ljubljana',
    colorScheme: 'light',
    storageState: state && existsSync(state) ? state : undefined,
    ...context,
  })
  await ctx.addInitScript(overlay)
  const page = await ctx.newPage()
  await fitWindow(page)
  page.setDefaultTimeout(DRY ? 6000 : 20_000)
  const h = helpers(page, role)
  // Loaded before the recording starts: no blank page at the start of a clip.
  if (start)
    await h.go(start)
  if (setup)
    await setup(page, h)
  const file = join(OUT, `${String(clips.length + 1).padStart(2, '0')}-${name}.mp4`)
  const rec = await startRecording(page, file)
  h.rec = rec
  const begin = offset
  h.captions.push({ t: 0, text: '', role })
  let done = false
  try {
    await run(page, h)
    await h.settle()
    done = true
  }
  catch (error) {
    await page.screenshot({ path: join(OUT, DRY ? `fail-${name}.png` : 'fail.png') }).catch(() => {})
    // A dry run goes on, to say everything that broke at once.
    if (!DRY)
      throw error
    process.exitCode = 1
    console.log(`  ✗ ${name}: ${error.message.split('\n').slice(0, 4).join(' ')}\n    ${error.stack.split('\n').find(l => /tour|journey|takes/.test(l))?.trim()}`)
  }
  finally {
    await sleep(400)
    const duration = await rec.stop()
    for (const c of h.captions)
      captions.push({ ...c, t: begin + c.t })
    // Where the clicks landed (CSS px of VIEWPORT, s into the clip): pretty.mjs zooms in on them. Clicks and keys
    // (typing for d s, or one key) are its sound effects. `page` is the size those px are in.
    clips.push({ file, duration, name, role, scene: currentScene, page: [VIEWPORT.width, VIEWPORT.height], clicks: h.clicks, keys: h.keys, cursor: h.cursor })
    offset += duration
    console.log(`  ${name}: ${duration.toFixed(1)} s`)
    if (done)
      saveProgress()
    if (state)
      await ctx.storageState({ path: state })
    await ctx.close()
  }
}

// ─── what a scene does ───

const escapeRe = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

// How long a caption stays at least: viewers read slower than they think, many in their second language.
const READ = { base: 0.9, wordsPerSecond: 3.2 }

export function helpers(page, role) {
  let mouse = { x: 700, y: 400 }
  let reading = null
  const h = {
    page,
    captions: [],
    clicks: [],
    keys: [],
    // Where the cursor went: [s into the clip, x, y] at every step, for the trailer's camera to follow it.
    cursor: [],
    rec: null,
    pause: (ms = 800) => sleep(DRY ? Math.min(ms, 120) : ms),
    /** Leaves a slow wait out of the video: the clip jumps from before it to after it. */
    async skip(wait) {
      h.rec.pause()
      try {
        return await wait()
      }
      finally {
        h.rec.resume()
      }
    },
    /** The band's text from now on, once the last one has been up long enough to read. */
    async say(text, ms = 0) {
      await h.settle()
      const t = h.rec?.now() ?? 0
      h.captions.push({ t, text, role })
      reading = text ? { t, s: READ.base + text.split(/\s+/).length / READ.wordsPerSecond, voice: NARRATE && !DRY && speak(text) } : null
      return h.pause(ms)
    },
    /** Waits until the caption on screen has been readable, and said, for long enough (the page holds still meanwhile). */
    async settle() {
      const r = reading
      if (!r || !h.rec || DRY)
        return
      const voice = await r.voice
      const left = r.t + Math.max(r.s, voice ? VOICE_AT + voice.duration + 0.35 : 0) - h.rec.now()
      if (left > 0)
        await sleep(left * 1000)
    },
    async hydrated() {
      await page.waitForFunction(() => document.getElementById('__nuxt')?.__vue_app__?.$nuxt?.isHydrating === false, null, { timeout: 30_000 })
    },
    async go(path) {
      await page.goto(BASE + path, { waitUntil: 'load' })
      await page.waitForLoadState('networkidle', { timeout: 8000 }).catch(() => {})
      await h.hydrated()
    },
    /** Moves the cursor like a hand would: eased, a few hundred ms. */
    async glide(x, y, { slow = 1 } = {}) {
      const dist = Math.hypot(x - mouse.x, y - mouse.y)
      const steps = Math.max(6, Math.min(28 * slow, Math.round(dist / (30 / slow))))
      for (let i = 1; i <= steps; i++) {
        const k = i / steps
        const e = k < 0.5 ? 2 * k * k : 1 - (-2 * k + 2) ** 2 / 2
        const [px, py] = [mouse.x + (x - mouse.x) * e, mouse.y + (y - mouse.y) * e]
        await page.mouse.move(px, py)
        h.cursor.push([+(h.rec?.now() ?? 0).toFixed(3), Math.round(px), Math.round(py)])
        await sleep(10)
      }
      mouse = { x, y }
    },
    /** Scrolls an element into the middle of the viewport, smoothly, if it isn't comfortably visible. */
    async show(locator, { block = 'center' } = {}) {
      await locator.waitFor({ state: 'visible' })
      const box = await locator.boundingBox()
      if (box && box.y >= 70 && box.y + Math.min(box.height, 300) <= VIEWPORT.height - 20)
        return box
      await locator.evaluate((el, block) => el.scrollIntoView({ block, behavior: 'smooth' }), block)
      let before = null
      for (let i = 0; i < 40; i++) {
        await sleep(80)
        const now = await locator.boundingBox()
        if (before && now && Math.abs(now.y - before.y) < 0.5)
          return now
        before = now
      }
      return locator.boundingBox()
    },
    async hover(locator) {
      const box = await h.show(locator)
      await h.glide(box.x + box.width / 2, box.y + box.height / 2)
    },
    async click(locator, { pause = 250, force = false, position, button } = {}) {
      const box = await h.show(locator)
      const x = box.x + (position?.x ?? box.width / 2)
      const y = box.y + (position?.y ?? box.height / 2)
      await h.glide(x, y)
      h.clicks.push({ t: h.rec?.now() ?? 0, x: Math.round(x), y: Math.round(y) })
      await sleep(120)
      await locator.click({ force, position, button })
      await sleep(pause)
    },
    /**
     * Drags with the mouse from one element to a point on another (or {x, y}), slowly enough to watch: pointer events,
     * as useDragSort and the file tree take them. `at` is where on the target, as fractions of its box.
     */
    async drag(from, to, { at = { x: 0.5, y: 0.5 }, hold = 250, slow = 2.5 } = {}) {
      const a = await h.show(from)
      await h.glide(a.x + a.width / 2, a.y + Math.min(a.height / 2, 24))
      await sleep(200)
      await page.mouse.down()
      await sleep(hold)
      // A few px first: the drag lifts on movement.
      await h.glide(mouse.x + 6, mouse.y + 4)
      const b = to.x != null ? to : await to.boundingBox()
      const x = to.x ?? b.x + b.width * at.x
      const y = to.x != null ? to.y : b.y + b.height * at.y
      await h.glide(x, y, { slow })
      await sleep(350)
      await page.mouse.up()
      await sleep(600)
    },
    /** Presses a key combination and shows it as keycaps. */
    async key(combo, { show = true, pause = 300 } = {}) {
      h.keys.push({ t: h.rec?.now() ?? 0, d: 0 })
      if (show)
        await page.evaluate(keys => window.__demoKeys?.(keys), combo.split('+').map(k => ({ Control: 'Ctrl', Enter: '⏎', Escape: 'Esc' })[k] ?? k))
      await sleep(150)
      await page.keyboard.press(combo)
      await sleep(pause)
    },
    /** Clicks into a field and types, at `delay` ms a key (0: pasted at once). */
    async type(locator, text, { delay = 35, clear = false } = {}) {
      await h.click(locator, { pause: 100 })
      if (clear) {
        await page.keyboard.press('Control+A')
        await page.keyboard.press('Backspace')
      }
      if (delay) {
        h.keys.push({ t: h.rec?.now() ?? 0, d: text.length * delay / 1000 })
        await page.keyboard.type(text, { delay: DRY ? 0 : delay })
      }
      else {
        await page.keyboard.insertText(text)
      }
      await sleep(200)
    },
    /** A Vuetify text field by its label. */
    field: (label, scope = page) => scope.getByLabel(label, { exact: true }),
    /** A Vuetify select/autocomplete's box by its label (or aria-label: its input's accessible name). */
    box: (label, scope = page) => scope.locator('.v-field').filter({ has: page.getByRole('combobox', { name: label, exact: true }) }).first(),
    /** The open menu's (or autocomplete's) item. */
    option: (text, exact = true) => page.locator('.v-overlay--active .v-list-item').filter({ hasText: exact ? new RegExp(`^\\s*${escapeRe(text)}\\s*$`) : text }).first(),
    async choose(label, option, { scope = page, exact = true } = {}) {
      await h.click(h.box(label, scope))
      await h.click(h.option(option, exact))
    },
    /** Scrolls the window (or an element) by `dy` px, smoothly. */
    async scroll(dy, ms = 900, el) {
      if (el)
        await el.evaluate((e, dy) => e.scrollBy({ top: dy, behavior: 'smooth' }), dy)
      else
        await page.evaluate(dy => window.scrollBy({ top: dy, behavior: 'smooth' }), dy)
      await sleep(ms)
    },
    async top(ms = 700) {
      await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'smooth' }))
      await sleep(ms)
    },
    toast: text => page.locator('.v-snackbar').filter({ hasText: text }).first(),
    dialog: () => page.locator('.v-overlay--active .v-overlay__content').last(),
  }
  return h
}

/** A terminal window, drawn in the page; terminal() types into it. */
export async function terminalPage(page) {
  await page.setContent(`<!doctype html><html><head><meta charset="utf-8"><style>
    html, body { margin: 0; height: 100%; }
    body { display: grid; place-items: center; background: radial-gradient(ellipse at 30% 10%, #1f3d7a, #0b1322 70%); }
    .win { width: 1180px; height: 640px; border-radius: 12px; overflow: hidden; background: #0f1420; box-shadow: 0 40px 80px -20px #000a, 0 0 0 1px #ffffff1a; display: flex; flex-direction: column; }
    .bar { flex: none; height: 38px; display: flex; align-items: center; gap: 8px; padding: 0 16px; background: #1b2130; color: #9aa4b8; font: 600 14px Inter, system-ui, sans-serif; }
    .bar i { width: 12px; height: 12px; border-radius: 50%; } .bar span { margin: 0 auto; transform: translateX(-30px); }
    #t { flex: 1; margin: 0; padding: 18px 22px; overflow: hidden; color: #d7dce5; font: 17px/1.5 'JetBrains Mono', 'JetBrainsMono Nerd Font', monospace; white-space: pre-wrap; }
    .p { color: #7ee2a8; } .d { color: #7aa7ff; } .s { color: #d7dce5; } .out { color: #b9c1cf; }
    .b { font-weight: 700; } .r { color: #ff7b72; } .g { color: #7ee2a8; } .y { color: #e3c06b; } .c { color: #79c0ff; }
    .caret { display: inline-block; width: 9px; height: 1.1em; vertical-align: -3px; background: #d7dce5; animation: blink 1s steps(1) infinite; }
    @keyframes blink { 50% { opacity: 0 } }
    #__demo .cursor { display: none; }
  </style></head><body><div class="win"><div class="bar"><i style="background:#ff5f57"></i><i style="background:#febc2e"></i><i style="background:#28c840"></i><span>alice@laptop: ~/work</span></div><pre id="t"></pre></div>
  <script>
    const t = document.getElementById('t')
    const end = () => t.scrollTop = t.scrollHeight
    window.__term = {
      dir: '~/work',
      prompt() {
        const line = document.createElement('div')
        line.innerHTML = '<span class="p">alice@laptop</span> <span class="d">' + this.dir + '</span> <span class="s">$</span> <span class="cmd"></span><span class="caret"></span>'
        t.append(line)
        this.cmd = line.querySelector('.cmd')
        end()
      },
      type(c) { this.cmd.textContent += c },
      output(html) {
        t.querySelector('.caret')?.remove()
        if (html) {
          const out = document.createElement('div')
          out.className = 'out'
          out.innerHTML = html
          t.append(out)
        }
        end()
      },
    }
  </script></body></html>`)
  await page.addScriptTag({ content: `(${overlay})()` })
}

// ─── title cards ───

const LOGO = readFileSync(new URL('../../docs/kova.svg', import.meta.url), 'utf8')

function cardHtml(title, subtitle, kicker) {
  return `<!doctype html><html><head><meta charset="utf-8"><style>
@font-face { font-family: Inter; src: url(data:font/ttf;base64,${fontB64('Inter-Bold.ttf')}); font-weight: 700; }
@font-face { font-family: Inter; src: url(data:font/ttf;base64,${fontB64('Inter-Regular.ttf')}); font-weight: 400; }
html, body { margin: 0; height: 100%; }
body { display: grid; place-items: center; background: radial-gradient(ellipse at 30% 20%, #23458f, #0b1322 70%); color: #fff; font-family: Inter, sans-serif; }
main { width: 980px; }
svg { width: 72px; height: 72px; margin-bottom: 26px; }
.k { font-size: 18px; letter-spacing: .18em; text-transform: uppercase; color: #ffb27a; margin-bottom: 18px; }
h1 { font-size: 54px; line-height: 1.12; margin: 0 0 22px; font-weight: 700; }
p { font-size: 24px; line-height: 1.5; color: #cbd5e1; margin: 0; white-space: pre-line; }
</style></head><body><main>${LOGO}${kicker ? `<div class="k">${kicker}</div>` : ''}<h1>${title}</h1>${subtitle ? `<p>${subtitle}</p>` : ''}</main></body></html>`
}

const fontCache = {}
function fontB64(name) {
  return fontCache[name] ??= readFileSync(join(FONTS, name)).toString('base64')
}

/** A title card; `say` is what the narrator says over it (else its title), from 1 s in. */
export async function card(browser, { title, subtitle, kicker, say = title, ms = 4500, name = 'card' }) {
  const voice = NARRATE && !DRY && await speak(say)
  if (voice)
    ms = Math.max(ms, (1 + voice.duration + 1.5) * 1000)
  await scene(browser, { name, role: 'KOVA', setup: page => page.setContent(cardHtml(title, subtitle, kicker)) }, async (page, h) => {
    await h.say('', ms)
  })
  // pretty.mjs draws its own card from the text.
  clips.at(-1).card = { title, subtitle, kicker, say }
  saveProgress()
}

// ─── the plain video (pretty.mjs makes the composed one) ───

export const ROLES = {
  VISITOR: { label: 'Visitor', band: '0x475569', color: '#94a3b8' },
  ALICE: { label: 'alice · owner', band: '0x1d4ed8', color: '#60a5fa' },
  BOB: { label: 'bob · developer', band: '0xc2410c', color: '#fb923c' },
  CAROL: { label: 'carol · developer', band: '0xbe185d', color: '#f472b6' },
  MIRA: { label: 'mira · site admin', band: '0x6d28d9', color: '#a78bfa' },
  TERMINAL: { label: 'terminal', band: '0x047857', color: '#34d399' },
  KOVA: { label: 'Kova', band: '0x334155', color: '#94a3b8' },
}

export async function finish(file = join(OUT, 'kova-tour.mp4')) {
  if (DRY)
    return console.log(process.exitCode ? 'dry run: the steps marked ✗ need a look' : 'dry run: every step found what it needs')
  const list = join(OUT, 'clips.txt')
  writeFileSync(list, clips.map(c => `file '${c.file}'`).join('\n'))
  const joined = join(OUT, 'joined.mp4')
  await run('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'concat', '-safe', '0', '-i', list, '-c', 'copy', joined])

  // The band: role box, chapter (small) and caption, each shown until the next one.
  const dir = join(OUT, 'text')
  mkdirSync(dir, { recursive: true })
  const end = offset
  const filters = [`scale=${PW}:${PH}:flags=lanczos`, `pad=${PW}:${PH + BAND}:0:0:color=0x0f172a`]
  const text = (i, kind, value) => {
    const path = join(dir, `${kind}-${i}.txt`)
    writeFileSync(path, value)
    return path
  }
  const window = (a, b) => `enable='between(t,${a.toFixed(3)},${(b - 0.001).toFixed(3)})'`
  captions.forEach((c, i) => {
    const until = captions[i + 1]?.t ?? end
    if (!c.text)
      return
    const role = ROLES[c.role] ?? ROLES.KOVA
    filters.push(`drawbox=x=24:y=${PH + 13}:w=200:h=54:color=${role.band}@1:t=fill:${window(c.t, until)}`)
    filters.push(`drawtext=fontfile=${FONTS}/Inter-Bold.ttf:textfile=${text(i, 'role', role.label)}:expansion=none:fontsize=19:fontcolor=white:x=24+(200-tw)/2:y=${PH + 31}:${window(c.t, until)}`)
    filters.push(`drawtext=fontfile=${FONTS}/Inter-Regular.ttf:textfile=${text(i, 'cap', c.text)}:expansion=none:fontsize=27:fontcolor=white:x=248:y=${PH + 37}:${window(c.t, until)}`)
  })
  chapters.forEach((c, i) => {
    const until = chapters[i + 1]?.t ?? end
    filters.push(`drawtext=fontfile=${FONTS}/Inter-Regular.ttf:textfile=${text(i, 'chapter', c.title)}:expansion=none:fontsize=18:fontcolor=0x94a3b8:x=248:y=${PH + 12}:${window(c.t, until)}`)
  })
  const script = join(OUT, 'band.txt')
  writeFileSync(script, filters.join(',\n'))
  await run('ffmpeg', ['-y', '-loglevel', 'error', '-i', joined, '-/filter:v', script, '-c:v', 'libx264', '-preset', 'slow', '-crf', '20', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', file])
  rmSync(joined)
  const stamp = s => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`
  const toc = chapters.map(c => `${stamp(c.t)} ${c.title}`).join('\n')
  writeFileSync(join(OUT, 'chapters.txt'), `${toc}\n`)
  // Everything pretty.mjs needs to compose the film from the same clips.
  writeFileSync(join(OUT, 'timeline.json'), JSON.stringify({ clips, captions, chapters }, null, 1))
  console.log(`\n${file} (${stamp(end)})\n${toc}`)
}

function run(cmd, args) {
  return new Promise((resolve, reject) => {
    const p = spawn(cmd, args, { stdio: 'inherit' })
    p.on('close', code => code ? reject(new Error(`${cmd} exited ${code}`)) : resolve())
  })
}
