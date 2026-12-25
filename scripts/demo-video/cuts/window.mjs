// The window everything is shown in, and the picture on the room's monitor: the same html, so the cut from one to the
// other (cuts/home.mjs, q20) doesn't show. 16:9 with its bar, as the monitor is; its page as journey.mjs records it.
export const WINDOW = { x: 200, y: 180, w: 1520, h: 855 }
export const VIEW = { w: 1520, h: 792 }
export const CHROME = WINDOW.h - VIEW.h

export const windowHtml = (inner, url, light = false) => `<div class="win big ${light ? 'light' : ''}"><div class="chrome"><i></i><i></i><i></i><span class="url"><b>${url}</b></span></div>${inner}</div>`

export const windowCss = `
.win.big { width: ${WINDOW.w}px; height: ${WINDOW.h}px; border-radius: 18px; overflow: hidden; background: #11131c; box-shadow: 0 0 0 1px rgba(255,255,255,.16), 0 60px 140px -20px rgba(0,0,0,.75), 0 0 170px -10px rgba(90,140,255,.38); }
.win.big .chrome { box-sizing: border-box; height: ${CHROME}px; display: flex; align-items: center; gap: 11px; padding: 0 24px; background: #1c2130; border: 0; border-bottom: 1px solid #2a3042; }
.win.big .chrome i { width: 16px; height: 16px; border-radius: 50%; background: #ff5f57; } .win.big .chrome i:nth-child(2) { background: #febc2e; } .win.big .chrome i:nth-child(3) { background: #28c840; }
.win.big .chrome .url { margin: 0 auto; min-width: 46%; padding: 8px 24px; border-radius: 11px; background: #10131d; color: #b9c4da; font-family: Inter, sans-serif; font-size: 22px; font-weight: 500; text-align: center; transform: translateX(-35px); }
.win.big .chrome .url b { font-weight: 500; }
.win.big .view { background: #11131c; }
.win.big.light { background: #fff; } .win.big.light .chrome { background: #e9ecf3; border-color: #d8dde8; } .win.big.light .chrome .url { background: #fff; color: #333b4d; }
`
