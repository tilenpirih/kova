// The shots film.mjs renders, each a moment in seconds → the camera (room.py's metres: x right, y into the wall, z up),
// how far up each lamp is, and what's on the monitor. The times are the cut's beats (cuts/home.mjs), at 127 a minute.
const BEAT = 60 / 127
const clamp = x => Math.min(1, Math.max(0, x))
const mix = (a, b, k) => Array.isArray(a) ? a.map((v, i) => v + (b[i] - v) * k) : a + (b - a) * k
function smooth(at) {
  const x = clamp(at)
  return x * x * x * (x * (x * 6 - 15) + 10)
}
const ramp = (t, a, b) => smooth((t - a) / (b - a))

// room.py's, to the millimetre: a screen's width at this height and distance fills the frame.
const SCREEN = { x: 0.12, y: -0.330, z: 1.165, h: 0.495 }
const SERVER = { x: 1.09, y: -0.205, z: 1.44 + 0.084 }
/** Where a lens of `fov` degrees must stand for something `h` high at y to fill the frame's height exactly. */
const stand = (h, fov) => h / 2 / Math.tan(fov * Math.PI / 360)

/** Straight in front of the monitor, its picture the whole frame. */
const FOV = 31
const FACE = { from: [SCREEN.x, SCREEN.y - stand(SCREEN.h, FOV), SCREEN.z], to: [SCREEN.x, 0, SCREEN.z] }
/** Straight in front of the server, its front TILE px high in a frame of 1080, where the end card draws the mark. */
export const TILE = { size: 300, x: 960, y: 330 }
const HIGH = 0.16 * 1080 / TILE.size
const MARK = [SERVER.x - (TILE.x - 960) / 1080 * HIGH, SERVER.z + (TILE.y - 540) / 1080 * HIGH]
const CLOSE = { from: [MARK[0], SERVER.y - stand(HIGH, FOV), MARK[1]], to: [MARK[0], 0, MARK[1]] }
const WIDE = { from: [0.24, -3.72, 1.42], to: [0.24, 0, 1.40] }

export const SHOTS = {
  // Night. Nothing is on.
  night: {
    seconds: 7 * BEAT,
    at(t) {
      const k = t / (7 * BEAT)
      return { from: mix([0.02, -4.12, 1.38], WIDE.from, k), to: mix([0.10, 0, 1.40], WIDE.to, k), fov: FOV, focus: 3.6, aperture: 0.013, up: { moon: 1.5 }, dawn: 0, exposure: 1.35, bloom: 0.5 }
    },
  },
  // The shelf: a blink, and it's on.
  shelf: {
    seconds: 7 * BEAT,
    at(t) {
      const k = t / (7 * BEAT)
      const on = 3 * BEAT
      const blink = t > on - 0.20 && t < on - 0.13 ? 0.5 : 0
      const led = Math.max(blink, t < on ? 0 : 1 + 0.9 * Math.exp(-(t - on) * 5))
      return { from: mix([0.86, -1.50, 1.60], [0.92, -1.22, 1.575], k), to: mix([0.90, 0, 1.555], [0.935, 0, 1.55], k), fov: FOV, focus: 1.10 - 0.1 * k, aperture: 0.012, up: { moon: 1.5, led: led * 0.55 }, led, dawn: 0, exposure: 1.5, bloom: 0.75 }
    },
  },
  // The monitor wakes, and in.
  wake: {
    seconds: 6 * BEAT,
    pictures: ['out/room/win-issue.png'],
    at(t) {
      const lit = ramp(t, 0.35 * BEAT, 1.3 * BEAT)
      const k = ramp(t, 0.9 * BEAT, 6 * BEAT - 1 / 60)
      const plain = ramp(t, 4.3 * BEAT, 5.8 * BEAT)
      const start = { from: [0.92 - 0.03 * t, -2.55, 1.46], to: [0.50 - 0.03 * t, 0, 1.33] }
      return { from: mix(start.from, FACE.from, k), to: mix(start.to, FACE.to, k), fov: FOV, focus: mix(2.25, FACE.from[1] * -1 + SCREEN.y, k), aperture: 0.012 * (1 - k), up: { moon: 1.5, led: 0.45, screen: lit, glow: lit * 1.1 }, led: 1, lit: mix(lit, 1, plain), picture: 'out/room/win-issue.png', dawn: 0, exposure: mix(1.4, 1, plain), bloom: 0.55 * (1 - plain), veil: 1 - plain, plain }
    },
  },
  // Out of the monitor into the morning; then to the little box that ran all night.
  dawn: {
    seconds: 12 * BEAT,
    pictures: ['out/room/win-home.png'],
    at(t) {
      const back = ramp(t, 0, 5.2 * BEAT)
      const near = ramp(t, 7.4 * BEAT, 12 * BEAT - 1 / 60)
      const plain = 1 - ramp(t, 0, 1.2 * BEAT)
      const day = ramp(t, 0.6 * BEAT, 6 * BEAT)
      const drift = { from: [WIDE.from[0] + 0.02 * t, WIDE.from[1] + 0.03 * t, WIDE.from[2]], to: [WIDE.to[0] + 0.02 * t, 0, WIDE.to[2]] }
      const from = mix(mix(FACE.from, drift.from, back), CLOSE.from, near)
      return { from, to: mix(mix(FACE.to, drift.to, back), CLOSE.to, near), fov: FOV, focus: mix(mix(stand(SCREEN.h, FOV), 3.5, back), stand(HIGH, FOV), near), aperture: 0.013 * back * (1 - near * 0.6), up: { moon: 1.5 * (1 - day), dawn: day, led: 0.4, screen: 1 - day * 0.35, glow: 1 - day * 0.7 }, led: 1, lit: mix(1, 0.85, back), picture: 'out/room/win-home.png', dawn: day, exposure: mix(1, mix(1.35, 1.5, day), 1 - plain), bloom: 0.5 * (1 - plain), veil: 1 - plain, plain }
    },
  },
}
export { BEAT }
