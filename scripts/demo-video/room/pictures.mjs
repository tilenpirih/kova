// What's on the room's monitor (shots.js `pictures`): the cut's own window with a page in it, the size of the frame, so
// flying into the monitor ends on exactly what the film goes on with.   node room/pictures.mjs
import { execFileSync } from 'node:child_process'
import { mkdirSync, readFileSync } from 'node:fs'
import { chromium } from 'playwright-core'
import { VIEW, WINDOW, windowCss, windowHtml } from '../cuts/window.mjs'

const OUT = new URL('../.work/out/', import.meta.url).pathname
mkdirSync(`${OUT}room`, { recursive: true })
const data = (file, type) => `data:${type};base64,${readFileSync(file).toString('base64')}`
execFileSync('ffmpeg', ['-v', 'error', '-y', '-ss', '0.75', '-i', `${OUT}journey/issue.mp4`, '-frames:v', '1', `${OUT}room/issue.png`])
const HOST = 'git.acme.studio'
const PICTURES = {
  issue: windowHtml(`<img src="${data(`${OUT}room/issue.png`, 'image/png')}">`, `${HOST}/acme/mobile-app/issues`),
  home: windowHtml(`<img src="${data(`${OUT}journey/themes/kova-light.jpg`, 'image/jpeg')}">`, `${HOST}/acme/kova`, true),
}
const browser = await chromium.launch()
const page = await browser.newPage({ viewport: { width: WINDOW.w, height: WINDOW.h }, deviceScaleFactor: 3840 / WINDOW.w })
for (const [name, html] of Object.entries(PICTURES)) {
  await page.setContent(`<style>body { margin: 0 } img { display: block; width: ${VIEW.w}px; height: ${VIEW.h}px; object-fit: cover; object-position: 0 0 } ${windowCss} .win.big { border-radius: 0; box-shadow: none }</style>${html}`)
  await page.evaluate(() => document.fonts.ready)
  await page.screenshot({ path: `${OUT}room/win-${name}.png` })
}
await browser.close()
