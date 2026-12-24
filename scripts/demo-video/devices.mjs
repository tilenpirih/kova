// The trailer's devices: Kova at a desktop's, a tablet's and a phone's width at once, three iframes in one recording,
// so the three play in step. Into .work/out/devices/ (the tour's timeline stays as it is), with devices.json: the clips
// and where each device's picture is in them (the trailer crops it out). Run on the tour's server after a recording
// (env.sh restart), with the tour's saved sessions:
//   DEMO_OUT=scripts/demo-video/.work/out/devices/ NARRATE=0 node scripts/demo-video/devices.mjs
import { readFileSync, writeFileSync } from 'node:fs'
import { BASE, launch, OUT, overlay, scene, setScene, sleep } from './lib.mjs'

const STATE = new URL('./.work/out/state/alice.json', import.meta.url).pathname
// CSS px of the 1440 × 750 page: [left, top, width, height, scale]. Rendered at the page's device scale (2) times
// scale: the desktop at 1440 × 750 px, the tablet at 820 × 1180, the phone at 546 × 1182.
const DEVICES = {
  desk: [0, 0, 1440, 750, 0.5],
  tab: [740, 0, 820, 1180, 0.5],
  phone: [1160, 0, 390, 844, 0.7],
}

/** The three iframes on the site's origin (its cookies), each on `path`. */
async function devicesPage(page, path) {
  await page.goto(`${BASE}/api/health`)
  await page.setContent(`<!doctype html><html><head><meta charset="utf-8"><style>
    html, body { margin: 0; height: 100%; background: #000; overflow: hidden; }
    iframe { position: absolute; border: 0; transform-origin: 0 0; background: #fff; }
  </style></head><body>
    ${Object.entries(DEVICES).map(([id, [x, y, w, h, s]]) => `<iframe id="${id}" src="${BASE}${path}" style="left:${x}px;top:${y}px;width:${w}px;height:${h}px;transform:scale(${s})"></iframe>`).join('\n')}
  </body></html>`)
  await page.addScriptTag({ content: `(${overlay})()` })
  for (const frame of page.mainFrame().childFrames()) {
    await frame.waitForLoadState('load')
    await frame.waitForFunction(() => document.getElementById('__nuxt')?.__vue_app__?.$nuxt?.isHydrating === false, null, { timeout: 30_000 })
  }
  await sleep(1500)
}

/** Runs fn in every device's page at once. */
const all = (page, fn) => Promise.all(Object.keys(DEVICES).map(id => page.frameLocator(`#${id}`).locator('body').evaluate(fn)))
// One column along: its width and the gap (the tablet and the phone snap to it).
function nextColumn(body) {
  const row = body.querySelector('main .overflow-x-auto:has(section)')
  row.scrollBy({ left: row.querySelector('.relative.flex').children[0].offsetWidth + 12, behavior: 'smooth' })
}
const down = body => (document.scrollingElement ?? body).scrollBy({ top: 420, behavior: 'smooth' })

const SCENES = [
  ['devices-board', '/acme/website/board', async (page, h) => {
    await h.pause(1600)
    await all(page, nextColumn)
    await h.pause(2200)
    await all(page, nextColumn)
    await h.pause(2600)
  }],
  ['devices-issues', '/acme/website/issues', async (page, h) => {
    await h.pause(1600)
    await all(page, down)
    await h.pause(3000)
  }],
  ['devices-repo', '/acme/website', async (page, h) => {
    await h.pause(1600)
    await all(page, down)
    await h.pause(3000)
  }],
]

const browser = await launch()
try {
  for (const [name, path, run] of SCENES) {
    setScene(name)
    // Her session, not saved back: the tour's own stays as it was.
    await scene(browser, { name, role: 'ALICE', context: { storageState: STATE }, setup: page => devicesPage(page, path) }, run)
  }
}
finally {
  await browser.close()
}
const crop = Object.fromEntries(Object.entries(DEVICES).map(([id, [x, y, w, h, s]]) => [id, { x, y, w: w * s, h: h * s }]))
const { clips } = JSON.parse(readFileSync(`${OUT}progress.json`, 'utf8'))
writeFileSync(`${OUT}devices.json`, JSON.stringify({ crop, clips }, null, 1))
console.log(`${OUT}devices.json`)
