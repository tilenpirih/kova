// Blue: a dark blue ground (the tour's), held for the whole film (no ground changes at all), one window on it and a line under it
// saying what happens. The build is four verbs with the camera on the cursor; past the drop the camera is calm (a
// feature a bar, a slow push). The board sweeps through its themes, light to dark, a wipe on each beat and then each
// half beat into the fill: the theme flicker without the strobe (light and dark alternated in the take, so a cut a half
// beat flashed the screen white and black). `opts.side`: the drop's features with the name big beside a smaller window
// (blue-side.mjs).
//   q0–8     the line, alone
//   q8–36    Plan · Code · Review · Ship: a take each, said under the window
//   q36–44   Meet; the mark draws itself into the drop, its name
//   q44–64   a feature a bar
//   q64–72   the board through ten themes, light to dark, wiped on the beat, then the half beat; back home to Kova's
//   q72–88   what's new, a bar each (migrations, subgroups, confidential issues); one process, one file
//   q88–92   one command to run it
//   q92–108  a desktop, a tablet and a phone, lit on the drop
//   q108–120 the rest of it: six windows in a grid, one a half beat
//   q120–    the mark, the end card
import { parts } from './parts.mjs'

export default function blue(api, opts = {}) {
  const { T, END, BEAT, follow, type, wordmark, words, esc, id, on, fx, html, js, css, readAt } = api
  const { HOST, view, win, layer, place, rise, trio, drawnMark } = parts(api)
  const flash = (q, from, d) => js.push(`flash(${from}, ${d}, ${T(q)})`)
  const [W, H] = [1600, Math.round(1600 / 1.92)]
  const X = (1920 - W) / 2
  const Y = 46

  // One ground: the tour's dark ink, its glow drifting slowly across the minute; nothing changes colour.
  html.unshift(`<div id="ground"><div class="glow"></div></div>`)
  js.push(`tl.fromTo('#ground .glow', { x: -180, y: -60 }, { x: 180, y: 60, duration: ${END.toFixed(3)}, ease: 'none' }, 0)`)

  /** A line under the window from beat a to b: `lead` in orange, then the rest. */
  function say(a, b, lead, text) {
    const cid = id('c')
    html.push(`<div id="${cid}" class="say"><span>${lead ? `<span class="w accent">${esc(lead)}</span> ` : ''}${words(text)}</span></div>`)
    on(`#${cid}`, T(a), T(b))
    js.push(`words('#${cid} .w', ${T(a) + 0.06})`)
    readAt.push(Math.min(T(a) + 0.9, T(b) - 0.05))
  }
  /** The window, holding `inner` from beat a to b, its address `url` (none: bare, a terminal). */
  function windowed(a, b, inner, url, { land = true } = {}) {
    const lid = layer(a, b, place(X, Y, win(inner, url ? { url: `${HOST}/${url}` } : { bare: true })))
    // Each new picture lands a touch large: the drop's pulse, not a jump.
    if (land)
      js.push(`tl.fromTo('#${lid} .at', { scale: 1.012 }, { scale: 1, duration: 0.45, ease: 'expo.out' }, ${T(a)})`)
    return lid
  }
  /** follow's take in a box w × h; `cap`: from a moment the tour's captions name, `after` s past it. */
  const inline = (a, b, w, h, o) => follow(a, b, { w, h, inline: true, ...o, ...(o.cap && { after: api.moment(o.take, o.cap, o.after ?? 0).t }) })
  /** A take in the window from beat a to b, the camera on its cursor (`zoom` how close it goes for a click). */
  function take(a, b, o, url, lead, text, land) {
    const lid = windowed(a, b, inline(a, b, W, H, o), url, { land })
    say(a, b, lead, text)
    return lid
  }

  // q0–8: the line, alone.
  type(0, 8, [[1, words('Your team\'s code')], [3, `${words('deserves a better')} <span class="w accent">home.</span>`]], 'mid clean')

  // q8–36: the everyday, a verb at a time, two bars down to one and a half. The window rises with the first, its
  // address typed; after that only what's in it changes.
  const BUILD = [
    [8, 16, { take: 'board-done', after: 0.35, rate: 1 }, 'acme/website/board', 'Plan.', 'Drag a card to Done, and its issue closes.'],
    [16, 24, { take: 'palette', after: 0.3, rate: 1.1 }, 'acme/kova', 'Code.', 'Ctrl+K, a few letters, and the file is open.'],
    [24, 30, { take: 'comment', after: 0.9, rate: 1.5 }, 'acme/website/pull/26', 'Review.', 'Comment on any line of a pull request.'],
    [30, 36, { take: 'merge', after: 0.4, rate: 1 }, 'acme/website/pull/26', 'Ship.', 'Approved? Merge it, right there.'],
  ]
  BUILD.forEach(([a, b, o, url, lead, text], i) => {
    const lid = take(a, b, o, url, lead, text, i > 0)
    if (i === 0) {
      rise(`#${lid} .at`, a, { y: 140, d: 0.9 })
      js.push(`tl.fromTo('#${lid} .url b', { clipPath: 'inset(0 100% 0 0)' }, { clipPath: 'inset(0 0% 0 0)', duration: 0.7, ease: 'steps(15)' }, ${T(a + 1)})`)
    }
  })
  fx('whoosh-cinematic', T(8), 0.2)

  // q36–44: Meet; the tile grows in with the K drawing itself (an empty tile read as a broken image); its name on the
  // drop, with the flash.
  drawnMark(37.5, 44, 37.6)
  type(37.5, 40, [[37.6, `<span class="w">Meet</span>`]], 'under clean')
  wordmark(40, 44, 'self-hosted git forge')
  flash(40, 0.45, 0.45)
  fx('impact-bass-1', T(40), 0.7)
  fx('sparkle', T(40) + 0.1, 0.25)

  // q44–64: a feature a bar, the camera calm: in a little for each click, never far. A bar is 1.8 s: six words at most.
  const FEATURES = [
    [{ take: 'search', after: 1.7, rate: 1.3 }, 'acme/kova/search', 'Search.', 'Every match, highlighted.'],
    [{ take: 'blame', after: 0.35, rate: 1.1 }, 'acme/kova', 'Blame.', 'Who changed each line.'],
    [{ take: 'suggest', after: 0.3, rate: 1.2 }, 'acme/website/pull/24', 'Suggestions.', 'Applied in one click.'],
    [{ take: 'pull', cap: 'Its checks', after: 0.6, rate: 1 }, 'acme/website/pull/23', 'Checks.', 'Green before it merges.'],
    [{ take: 'timer', after: 0.4, rate: 1 }, 'acme/website/issues/4', 'Time.', 'A timer on every page.'],
  ]
  if (opts.side) {
    // A smaller window on one side, the feature's name big on the other, the line under both.
    const FW = 1120
    const FH = Math.round(FW / 1.92)
    FEATURES.forEach(([o, url, lead, text], i) => {
      const a = 44 + 4 * i
      const left = i % 2 === 0
      const wx = left ? 700 : 100
      const big = place(wx, (1080 - FH - 44) / 2 - 40, win(inline(a, a + 4, FW, FH, { ...o, zoom: [1, 1.1] }), { url: `${HOST}/${url}` }))
      const lid = layer(a, a + 4, `${big}<div class="feat ${left ? '' : 'right'}"><div class="name">${words(lead.replace('.', ''))}</div></div>`)
      rise(`#${lid} .at`, a, { x: left ? 70 : -70, y: 0 })
      js.push(`words('#${lid} .name .w', ${T(a) + 0.08})`)
      say(a, a + 4, '', text)
    })
  }
  else {
    FEATURES.forEach(([o, url, lead, text], i) => take(44 + 4 * i, 48 + 4 * i, { zoom: [1, 1.25], ...o }, url, lead, text))
  }

  // q64–72: the board through its themes. The take sets one every 0.7 s, light and dark in turn; here they're put light
  // to dark (one turn to dark, not ten), each wiped in over the last along a lit edge: a beat each for four, then each
  // half beat through the fill, and home to Kova's on its last beat. The camera pushes in slowly across all of them.
  const LOOK = { kova: 0, catppuccin: 1, nord: 2, tokyo: 3, rosepine: 4, dracula: 5, gruvbox: 6, solarized: 7, forest: 8, midnight: 9 }
  const SWEEP = [[64, 'kova'], [65, 'nord'], [66, 'forest'], [67, 'gruvbox'], [68, 'rosepine'], [68.5, 'dracula'], [69, 'solarized'], [69.5, 'catppuccin'], [70, 'tokyo'], [70.5, 'midnight'], [71, 'kova']]
  const zoomAt = q => 1 + 0.06 * (q - 64) / 8
  const segs = SWEEP.map(([a, look], i) => {
    const next = SWEEP[i + 1]?.[0] ?? 72
    const wipe = next - a >= 1 ? 0.6 : 0.4 // in beats: the next one's wipe, over this one
    const b = Math.min(72, next + (next < 72 ? wipe : 0))
    // Never into the next look (0.7 s each in the take): slowed to fit.
    const rate = Math.min(1, 0.6 / (T(b) - T(a)))
    const sid = id('z')
    const inner = view(a, b, { w: W, h: H, clip: 'board-themes', after: 0.7 * LOOK[look] + 0.05, rate, from: [720, 375, zoomAt(a)], to: [720, 375, zoomAt(b)], ease: 'none' })
    on(`#${sid}`, T(a), T(b))
    if (i > 0) {
      const d = (SWEEP[i - 1] && a - SWEEP[i - 1][0] >= 1 ? 0.6 : 0.4) * BEAT
      js.push(`tl.fromTo('#${sid}', { clipPath: 'polygon(0% 0%, 0% 0%, -14% 100%, 0% 100%)' }, { clipPath: 'polygon(0% 0%, 114% 0%, 100% 100%, 0% 100%)', duration: ${d.toFixed(3)}, ease: 'power2.inOut' }, ${T(a)})`)
      js.push(`tl.fromTo('#edge${i}', { x: ${Math.round(-0.07 * W)}, autoAlpha: 1 }, { x: ${Math.round(1.07 * W)}, duration: ${d.toFixed(3)}, ease: 'power2.inOut' }, ${T(a)})`, `tl.set('#edge${i}', { autoAlpha: 0 }, ${(T(a) + d).toFixed(3)})`)
    }
    return `<div id="${sid}" class="seg">${inner}</div>${i > 0 ? `<i id="edge${i}" class="edge"></i>` : ''}`
  })
  windowed(64, 72, `<div class="sweep" style="width:${W}px;height:${H}px">${segs.join('')}</div>`, 'acme/website/board')
  say(64, 72, 'Themes.', 'Eleven of them, light and dark.')
  fx('whoosh-short', T(64), 0.12)
  fx('whoosh', T(68), 0.14)

  // q72–88: the silence: what's new, a bar each (takes.mjs's, each done start to finish); then the line about running it.
  const NEW = [
    [{ take: 'migrate', after: 0.35, rate: 1.35 }, 'new/migrate', 'New:', 'migrate from GitHub, GitLab, Gitea and Forgejo.'],
    [{ take: 'subgroup', after: 0.6, rate: 1.4 }, 'acme/clients', 'New:', 'subgroups, organizations within organizations.'],
    [{ take: 'confidential-take', after: 1.7, rate: 1.6, zoom: [1, 1.35] }, 'acme/website/issues/31', 'New:', 'confidential issues, on public repositories.'],
  ]
  NEW.forEach(([o, url, lead, text], i) => take(72 + 4 * i, 76 + 4 * i, { zoom: [1, 1.25], ...o }, url, lead, text))
  type(84, 88, [[84, words('One Node process.')], [85.5, words('One SQLite file.')]], 'mid clean')

  // q88–92: one command to run it, in close on the typing.
  take(88, 92, { take: 'docker', after: 0.2, zoom: [1.1, 1.7] }, null, 'Run it.', 'One container, one command.')
  fx('whoosh-cinematic', T(88), 0.18)

  // q92–108: a desktop, a tablet and a phone rise on the drop, the same page on each; the board, then the issues.
  const d1 = layer(92, 100, trio(92, 100, 'devices-board', { base: 880 }))
  ;[0, 1, 2].forEach(i => rise(`#${d1} .at:nth-child(${i + 1})`, 92 + i * 0.25, { y: 90, d: 0.7 }))
  layer(100, 108, trio(100, 108, 'devices-issues', { base: 880 }))
  say(92, 108, 'Every screen.', 'The same Kova on a desktop, a tablet and a phone.')
  flash(92, 0.4, 0.4)
  fx('impact-bass-1', T(92), 0.55)

  // q108–120: the rest of it: six windows in a grid, each named, one a half beat; held, the grid pushing in.
  const GRID = [
    ['issues', 'Milestones', 0.5, 'Issues & milestones'],
    ['board', 'Drag a card', 1, 'Boards'],
    ['wiki', 'The wiki', 2, 'Wiki'],
    ['refs', 'Releases', 1, 'Releases'],
    ['time-report', 'This week', 1.5, 'Time reports'],
    ['org-board', 'The organization', 1, 'Organizations'],
  ]
  const GW = 520
  const GH = Math.round(GW / 1.92)
  const cells = GRID.map(([clip, cap, after, name], i) => {
    const [c, r] = [i % 3, Math.floor(i / 3)]
    return place(120 + c * (GW + 60), 64 + r * (GH + 34 + 104), `${win(view(108, 120, { w: GW, h: GH, clip, cap, after, rate: 1, to: [720, 375, 1.04] }), { url: HOST, cls: 'small' })}<div class="cell">${esc(name)}</div>`)
  }).join('')
  const grid = layer(108, 120, `<div class="grid">${cells}</div>`)
  GRID.forEach((_, i) => rise(`#${grid} .at:nth-child(${i + 1})`, 108 + i / 2, { y: 40, d: 0.45 }))
  js.push(`tl.fromTo('#${grid} .grid', { scale: 1 }, { scale: 1.035, duration: ${T(12).toFixed(3)}, ease: 'none' }, ${T(108)})`)
  say(110, 120, '', 'And the rest a team needs, in the same app.')

  // q120–end: the mark draws itself again, and the end card.
  drawnMark(120, END / BEAT, 120.1, 'end')
  wordmark(124, END / BEAT, 'A lightweight self-hosted git forge, with a UI people enjoy using.', { chips: ['One container', 'One SQLite file', 'AGPL-3.0'], cls: 'end' })
  fx('impact-bass-2', T(124) - 0.12, 0.5)

  css.push(`
/* The tour's ground (pretty.mjs, the thumbnail): near-black ink lit from the top, Kova's blue glowing in two corners, a
   warm hint, a fine grid of dots. The first one, a brighter navy with blue and purple glows, read too bright. */
#ground { position: absolute; inset: 0; z-index: 0; overflow: hidden; background: radial-gradient(120% 90% at 50% 0%, #132447 0%, #0a1020 65%); }
#ground .glow { position: absolute; inset: -300px; background: radial-gradient(600px 600px at 520px 380px, rgba(47,107,219,.55), transparent), radial-gradient(650px 650px at 2030px 1350px, rgba(47,107,219,.45), transparent), radial-gradient(380px 380px at 1500px 1200px, rgba(255,138,61,.12), transparent); }
#ground::after { content: ''; position: absolute; inset: 0; background: radial-gradient(rgba(255,255,255,.05) 1px, transparent 1.5px) 0 0 / 28px 28px, radial-gradient(rgba(255,255,255,.07) 1.5px, transparent 2.2px) 0 0 / 84px 84px; }
.say { position: absolute; left: 0; right: 0; bottom: 44px; z-index: 6; text-align: center; visibility: hidden; opacity: 0; }
.say > span { font-size: 46px; font-weight: 700; letter-spacing: -.01em; color: #fff; text-shadow: 0 2px 18px rgba(0,0,0,.45); }
.win { box-shadow: 0 50px 120px -30px rgba(0,0,0,.6), 0 0 0 1px rgba(255,255,255,.18); }
.type.clean .box::before { display: none; }
.type.clean .line { text-shadow: 0 4px 30px rgba(0,0,0,.35); }

.sweep { position: relative; overflow: hidden; background: #fff; }
.seg { position: absolute; inset: 0; visibility: hidden; }
.edge { position: absolute; left: 0; top: -60px; width: 10px; height: ${H + 120}px; margin-left: -5px; z-index: 3; visibility: hidden; transform-origin: 50% 50%; rotate: ${(Math.atan(0.14 * W / H) * 180 / Math.PI).toFixed(1)}deg; pointer-events: none;
  background: linear-gradient(transparent, #fff 18%, #fff 82%, transparent); box-shadow: 0 0 24px 6px rgba(120,160,255,.9), 0 0 60px 18px rgba(255,138,61,.35); }

.grid { position: absolute; inset: 0; transform-origin: 50% 40%; }
.cell { margin-top: 16px; text-align: center; font-size: 34px; font-weight: 800; letter-spacing: -.01em; color: #fff; text-shadow: 0 2px 14px rgba(0,0,0,.4); }
.grid .win.small { margin-right: 0; }

.feat { position: absolute; left: 130px; top: 0; bottom: 100px; width: 500px; display: flex; flex-direction: column; justify-content: center; }
.feat.right { left: auto; right: 90px; width: 480px; }
.feat .name { font-size: 84px; font-weight: 900; letter-spacing: -.045em; line-height: .98; text-shadow: 0 6px 40px rgba(0,0,0,.35); }
`)
}
