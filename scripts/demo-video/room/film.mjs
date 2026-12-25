// Renders the room's shots (shots.js) to clips in .work/out/room, a frame at a time in a headless Chrome on the GPU:
//   node room/film.mjs                         every shot, 3840 × 2160 at 60 fps (RES=1080p for a quick one)
//   node room/film.mjs night dawn              these
//   node room/film.mjs still <shot> <s> <png>  one frame (or several: shot s png shot s png …)
// ROOM=room-fast: another bake than .work/room, a rough one to try things on.
// room.py has to have baked first (.work/room), pictures.mjs taken what the monitor shows. Not dependencies of Kova's,
// both unpacked by hand: Blender (blender.org) in .work/blender, three.js (pnpm add three@0.188) in .work/three.
import { Buffer } from 'node:buffer'
import { spawn } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { extname } from 'node:path'
import process from 'node:process'
import { chromium } from 'playwright-core'

const DIR = new URL('.', import.meta.url).pathname
const WORK = new URL('../.work/', import.meta.url).pathname
const THREE = `${WORK}three/node_modules/three/`
const [w, h] = process.env.RES === '1080p' ? [1920, 1080] : process.env.RES === '540p' ? [960, 540] : [3840, 2160]
const samples = process.env.SAMPLES ?? 32
const TYPES = { '.js': 'text/javascript', '.html': 'text/html', '.png': 'image/png', '.jpg': 'image/jpeg' }

const browser = await chromium.launch({ args: ['--use-angle=vulkan', '--enable-features=Vulkan', '--ignore-gpu-blocklist'] })
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } })
page.on('console', m => console.log('page:', m.text()))
page.on('pageerror', e => console.log('page:', e.message))
// Nothing leaves this machine: every file is one of ours.
await page.route('**/*', route => {
  const path = new URL(route.request().url()).pathname
  if (path === '/')
    return route.fulfill({ contentType: 'text/html', body: `<!doctype html><script type="importmap">{"imports":{"three":"/three/build/three.module.js","three/addons/":"/three/examples/jsm/"}}</script><body style="margin:0"><script type="module" src="/room.js"></script>` })
  const file = path.startsWith('/three/') ? THREE + path.slice(7) : path.startsWith('/work/') ? WORK + path.slice(6) : DIR + path.slice(1)
  return existsSync(file) ? route.fulfill({ contentType: TYPES[extname(file)] ?? 'application/octet-stream', body: readFileSync(file) }) : route.fulfill({ status: 404 })
})
await page.goto(`http://room.test/?w=${w}&h=${h}&samples=${samples}&from=${process.env.ROOM ?? 'room'}`)
await page.waitForFunction(() => window.ready, null, { timeout: 120_000 })
async function shoot(shot, t, frame) {
  return Buffer.from(await page.evaluate(([s, t, f]) => {
    window.draw(s, t, f)
    return window.png()
  }, [shot, t, frame]), 'base64')
}

const args = process.argv.slice(2)
if (args[0] === 'still') {
  for (let i = 1; i + 2 < args.length; i += 3)
    writeFileSync(args[i + 2], await shoot(args[i], Number(args[i + 1]), 0))
}
else {
  const { SHOTS } = await import('./shots.js')
  mkdirSync(`${WORK}out/room`, { recursive: true })
  for (const name of args.length ? args : Object.keys(SHOTS)) {
    const frames = Math.round(SHOTS[name].seconds * 60)
    // Nearly lossless: the trailer's own encoder comes after it.
    const ff = spawn('ffmpeg', ['-v', 'error', '-y', '-f', 'image2pipe', '-framerate', '60', '-c:v', 'png', '-i', '-', '-c:v', 'libx264', '-preset', 'fast', '-crf', '10', '-pix_fmt', 'yuv420p', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-colorspace', 'bt709', '-vf', 'scale=out_color_matrix=bt709', '-g', '30', `${WORK}out/room/${name}.mp4`], { stdio: ['pipe', 'inherit', 'inherit'] })
    const started = Date.now()
    for (let f = 0; f < frames; f++) {
      if (!ff.stdin.write(await shoot(name, f / 60, f)))
        await new Promise(resolve => ff.stdin.once('drain', resolve))
    }
    ff.stdin.end()
    await new Promise(resolve => ff.on('close', resolve))
    console.log(`${name}: ${frames} frames, ${((Date.now() - started) / frames).toFixed(0)} ms each`)
  }
}
await browser.close()
