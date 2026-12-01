// What the flat cuts (flat, punch, follow) share: Kova's mark, browser windows, layers, device frames drawn in CSS.
// docs/kova.svg, its strokes measured as 1 so they draw from 0 to 1.
export const MARK = `<svg viewBox="0 0 64 64"><rect width="64" height="64" rx="15" fill="#2f6bdb"/><g fill="none" stroke="#fff" stroke-width="6.5" stroke-linecap="round" stroke-linejoin="round"><path d="M21 14v36" pathLength="1" stroke-dasharray="1"/><path d="M44 15 28 32l16 17" pathLength="1" stroke-dasharray="1"/></g><circle cx="28" cy="32" r="6" fill="#ff8a3d" stroke="#2f6bdb" stroke-width="2.5"/></svg>`

export function parts({ T, video, frame, devices, esc, on, id, html, js, css }) {
  const HOST = 'git.acme.studio'

  /** A clip framed in a box w × h from beat a to b, its camera from one framing to another: html. */
  function view(a, b, { w, h, from = [720, 375, 1], to, ease = 'power1.inOut', rate = 1.2, ...clip }) {
    const [t0, t1] = [T(a), T(b)]
    const vid = id('w')
    to ??= [from[0], from[1], from[2] * 1.05]
    js.push(`tl.fromTo('#${vid} .cam', ${JSON.stringify(frame(from, w, h))}, { ...${JSON.stringify(frame(to, w, h))}, duration: ${(t1 - t0).toFixed(3)}, ease: '${ease}' }, ${t0})`)
    return `<div id="${vid}" class="view" style="width:${w}px;height:${h}px"><div class="cam">${video(t0, t1, { rate, ...clip })}</div></div>`
  }
  /** A browser window round a view, its address in the bar (or none: bare). */
  const win = (inner, { url = `${HOST}/acme/website`, bare = false, cls = '' } = {}) =>
    `<div class="win ${bare ? 'bare' : ''} ${cls}">${bare ? '' : `<div class="chrome"><i></i><i></i><i></i><span class="url"><b>${esc(url)}</b></span></div>`}${inner}</div>`
  /** Shown from beat a to b: inner, placed by its own style. */
  function layer(a, b, inner, cls = '') {
    const lid = id('y')
    html.push(`<div id="${lid}" class="layer ${cls}">${inner}</div>`)
    on(`#${lid}`, T(a), T(b))
    return lid
  }
  const place = (x, y, inner, extra = '') => `<div class="at" style="left:${x}px;top:${y}px;${extra}">${inner}</div>`
  const rise = (sel, q, { y = 60, x = 0, d = 0.55 } = {}) => js.push(`tl.fromTo('${sel}', { opacity: 0, x: ${x}, y: ${y} }, { opacity: 1, x: 0, y: 0, duration: ${d}, ease: 'expo.out' }, ${T(q)})`)

  /**
   * A desktop's, a tablet's and a phone's frame side by side, standing on `base`, each showing its part of a
   * devices.mjs clip from beat a to b (dark until lit). `size` scales them all.
   */
  function trio(a, b, clip, { lit = true, base = 820, size = 1 } = {}) {
    const FRAMES = { desk: [960, 500], tab: [330, 475], phone: [214, 463] }
    const gap = 56 * size
    const total = Object.values(FRAMES).reduce((s, [w]) => s + w * size, 0) + 2 * gap
    let x = Math.round((1920 - total) / 2)
    return Object.entries(FRAMES).map(([dev, [fw, fh]]) => {
      const [w, h] = [Math.round(fw * size), Math.round(fh * size)]
      const { x: cx, y: cy, w: cw } = devices.crop[dev]
      const s = w / cw
      const screen = `<div class="dev ${dev}" style="width:${w}px;height:${h}px"><div class="crop" style="transform:translate(${-cx * s}px,${-cy * s}px) scale(${s})">${video(T(a), T(b), { clip, rate: 1 })}</div></div>`
      const out = place(x, base - h, `<div class="frame ${dev}">${screen}${lit ? '' : '<div class="off"></div>'}</div>`)
      x += w + gap
      return out
    }).join('')
  }

  /**
   * The mark in a layer from beat a to b: its tile grows in, the K draws itself at beat `draw`, the dot lands. The
   * strokes start at once (an ease-in left an empty tile on screen long enough to read as a broken image).
   */
  function drawnMark(a, b, draw, cls = '') {
    const lid = layer(a, b, `<div class="mark ${cls}">${MARK}</div>`)
    js.push(
      `tl.fromTo('#${lid} .mark', { scale: 0.7, opacity: 0 }, { scale: 1, opacity: 1, duration: ${Math.max(0.25, T(draw) - T(a) - 0.1).toFixed(3)}, ease: 'power2.out' }, ${T(a)})`,
      `tl.fromTo('#${lid} path', { strokeDashoffset: 1 }, { strokeDashoffset: 0, duration: 0.5, ease: 'power2.out', stagger: 0.12 }, ${T(draw)})`,
      `tl.fromTo('#${lid} circle', { scale: 0, transformOrigin: '50% 50%' }, { scale: 1, duration: 0.45, ease: 'back.out(2.5)' }, ${T(draw) + 0.4})`,
    )
    return lid
  }

  css.push(`
.layer { z-index: 2; }
.at { position: absolute; }
.dev .crop { position: absolute; left: 0; top: 0; width: 1440px; height: 750px; transform-origin: 0 0; }
.dev video { display: block; width: 100%; height: 100%; }

.win { border-radius: 16px; overflow: hidden; background: #fff; box-shadow: 0 40px 90px -20px rgba(0,0,0,.65), 0 0 0 1px rgba(255,255,255,.1); }
.win.soft { box-shadow: 0 30px 70px -24px rgba(20,24,40,.35), 0 0 0 1px rgba(20,24,40,.08); }
.win.bare { border-radius: 14px; }
.chrome { height: 44px; display: flex; align-items: center; gap: 8px; padding: 0 16px; background: #eceef3; border-bottom: 1px solid #dde1e8; }
.chrome i { width: 12px; height: 12px; border-radius: 50%; background: #c9ced8; }
.chrome i:nth-child(1) { background: #ff5f57; } .chrome i:nth-child(2) { background: #febc2e; } .chrome i:nth-child(3) { background: #28c840; }
.chrome .url { margin: 0 auto; min-width: 46%; padding: 6px 18px; border-radius: 8px; background: #fff; color: #3b4252; font-size: 17px; font-weight: 500; text-align: center; }
.chrome .url b { display: inline-block; font-weight: 500; }
.win.small { display: inline-block; margin-right: 34px; border-radius: 12px; }
.win.small .chrome { height: 34px; } .win.small .chrome .url { font-size: 13px; padding: 4px 12px; }
.row { position: absolute; left: 0; white-space: nowrap; }

.frame { position: relative; background: #0b0d12; box-shadow: 0 40px 80px -20px rgba(0,0,0,.7), 0 0 0 1.5px #2c313c; }
.frame.desk { padding: 14px; border-radius: 18px; }
.frame.desk::after { content: ''; position: absolute; left: 50%; bottom: -60px; width: 160px; height: 60px; transform: translateX(-50%); background: linear-gradient(#2a2e37, #1a1d24); clip-path: polygon(22% 0, 78% 0, 100% 100%, 0 100%); }
.frame.tab { padding: 16px; border-radius: 30px; }
.frame.phone { padding: 10px; border-radius: 36px; }
.dev { position: relative; overflow: hidden; background: #fff; }
.frame.tab .dev { border-radius: 12px; } .frame.phone .dev { border-radius: 26px; }
.off { position: absolute; inset: 0; background: #0b0d12; border-radius: inherit; }

.mark { position: absolute; left: 50%; top: 200px; width: 360px; height: 360px; margin-left: -180px; filter: drop-shadow(0 30px 60px rgba(47,107,219,.45)); }
.mark.end { top: 150px; width: 300px; height: 300px; margin-left: -150px; }
.mark svg { width: 100%; height: 100%; }
.wordmark { z-index: 6; }
.type.head { align-items: flex-start; justify-content: center; text-align: center; padding-top: 70px; }
.type.head .box { align-self: flex-start; }
.type.head .box::before { display: none; }
.type.head .line { font-size: 76px; }
.type.foot { justify-content: center; text-align: center; }
.type.foot .box { align-self: flex-end; margin-bottom: 80px; }
.type.foot .box::before { display: none; }
.type.foot .line { font-size: 76px; }
`)
  return { HOST, view, win, layer, place, rise, trio, drawnMark }
}
