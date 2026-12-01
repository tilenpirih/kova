// Studio: devices in a dark studio. Every screen faces the camera (it turns at most ~12° off one), the camera moves
// slowly and evenly, a picture holds a bar or more and the cuts fall on downbeats: no whips, flicker or shake. Every
// other feature is the page itself, full frame, so it can be read. The second drop opens on a desktop, a tablet and a
// phone lighting up together, the same page on each.
//   q0–24   a monitor in the dark, switched on, the camera into its screen
//   q24–36  three takes, the camera on the cursor: a card to Done, Ctrl+K to a file, a pull request merged
//   q36–44  the mark turns to face the camera and draws itself on the drop; its name
//   q44–72  a feature a bar, a device and the page itself in turn
//   q72–88  the silence: what's new, one monitor, the camera drifting
//   q88–108 the rebuild in the dark, three devices; on the drop they light up; closer on the tablet and the phone
//   q108–120 back from one screen to a wall of them
//   q120–   the mark, the end card
export default function studio({ T, END, BEAT, stage, shot, follow, arrive, cam, screen, crop, label, type, wordmark, words, fx, js, css }) {
  // q0–8, the thin opening: the monitor off, its black glass catching the lights.
  stage(0, 8, {
    name: 's-dark',
    fstop: 2,
    lights: { key: 0.25, rim: 0.7, top: 0.3, glow: 1.3 },
    devices: [{ kind: 'monitor', ...screen('board'), power: [[0, 0]] }],
    camera: cam([[0, [-1.5, -4.6, 0.6], [0, 0, -0.1], 45], [8, [-1.1, -4.0, 0.35], [0, 0, -0.1], 48]]),
  })
  type(0, 8, [[1, words('Your team\'s code')], [3, `${words('deserves a better')} <span class="w accent">home.</span>`]], 'top')

  // q8–24: the bass in, the screen with it; the camera round to its front and in until the screen is the frame (50 mm,
  // 20.25 mm high: 1 m of screen fills the height at 2.469 m). The board from its start, on into q24's shot.
  stage(8, 24, {
    name: 's-on',
    devices: [{ kind: 'monitor', ...screen('board'), power: [[0, 0], [0.05, 0.6], [0.12, 0.25], [0.5, 1]] }],
    camera: cam([[0, [-1.1, -4.0, 0.35], [0, 0, -0.1], 48], [8, [-0.25, -3.6, 0.1], [0, 0, 0], 45], [16, [0, -2.469, 0], [0, 0, 0], 50]]),
  })
  type(9, 15.5, [[9, words('A git forge')], [11, `${words('you host')} <span class="w accent">yourself.</span>`]], 'low')
  // On a ground of its own: the screen fills the frame under it.
  label(17, 23, 'Everything your team needs', 'in one place')
  fx('whoosh-cinematic', T(16), 0.25)

  // q24–36: three takes, each one thing done, the camera on the cursor (in close for the click, back out for what it
  // did): a card dragged to Done, Ctrl+K to a file, an approved pull request merged.
  const BUILD = [
    [24, { take: 'board-done', after: 0.6, rate: 1.2 }, 'Drag to Done', 'and the issue closes'],
    [28, { take: 'palette', after: 0.8, rate: 1.3 }, 'Ctrl+K', 'to any file or page'],
    [32, { take: 'merge', after: 0.5, rate: 1.2 }, 'Merge', 'once it\'s approved'],
  ]
  BUILD.forEach(([a, take, name, sub]) => {
    follow(a, a + 4, take)
    // On the left: the effects show on the right (the card lands in Done, the Merged toast); gone for the last beat,
    // which is the result.
    label(a + 0.25, a + 3, name, sub)
  })

  // q36–44: the bass out; the mark turns to face the camera in the dark and draws itself on the drop.
  stage(36, 44, {
    name: 's-reveal',
    fstop: 3.2,
    lights: { key: 0.6, top: 0.5 },
    devices: [{ kind: 'logo', scale: 0.82, pos: [0, 0, 0.33], rot: [[0, [0, 0, -60]], [3.5, [0, 0, -10]], [4, [0, 0, 0]]].map(([q, r]) => [T(q), r]), draw: [[T(4), 0], [T(4) + 0.55, 1]], dot: [[T(4) + 0.4, 0.01], [T(4) + 0.75, 1]] }],
    camera: cam([[0, [0.6, -6.4, 0.2], [0, 0, 0.05], 70], [4, [0.2, -6.0, 0.15], [0, 0, 0.05], 70], [8, [-0.1, -5.7, 0.1], [0, 0, 0.05], 70]]),
  })
  // Where the name will land, so the two read as one: "Meet … Kova".
  type(37.5, 40, [[38, `<span class="w">Meet</span>`]], 'under')
  wordmark(40, 44, 'self-hosted git forge')
  js.push(`flash(0.45, 0.5, ${T(40)})`)
  fx('impact-bass-1', T(40), 0.7)
  fx('sparkle', T(40) + 0.45, 0.25)

  // q44–72, the drop and its fill: a feature a bar. A device the camera eases towards (a few degrees off its front at
  // most), then the page itself, framed on what matters.
  const DEVICE = {
    monitor: scr => ({ fstop: 2.2, devices: [{ kind: 'monitor', ...scr }], camera: cam([[0, [-0.35, -3.7, 0.3], [0, 0, -0.02], 45], [4, [0.1, -3.05, 0.12], [0, 0, 0], 45]]) }),
    // The lower half of the page, where a suggestion sits.
    panel: scr => ({ fstop: 2.4, devices: [{ kind: 'panel', ...scr }], camera: cam([[0, [-0.25, -2.6, -0.2], [0, 0, -0.2], 45], [4, [0.2, -2.4, -0.2], [0, 0, -0.2], 45]]) }),
    // A laptop on the floor (its screen's middle 0.43 m down): from the right, round to its front.
    laptop: scr => ({ fstop: 2.2, devices: [{ kind: 'laptop', ...scr, pos: [0, 0, -0.43] }], camera: cam([[0, [0.65, -3.3, 0.3], [0, 0.05, -0.5], 40], [4, [0.15, -3.05, 0.08], [0, 0.1, -0.45], 42]]) }),
    // The same from a little above, coming down to its front.
    crane: scr => ({ fstop: 2.2, devices: [{ kind: 'laptop', ...scr, pos: [0, 0, -0.43] }], camera: cam([[0, [-0.1, -3.1, 0.7], [0, 0.1, -0.45], 40], [4, [0.05, -3.0, 0.1], [0, 0.1, -0.45], 42]]) }),
  }
  const FEATURES = [
    ['Browse code', 'code', 'Highlighted code', 1, 'monitor'],
    ['Code review', 'review', 'Files changed', 1, [860, 520, 1.3]],
    ['Suggested changes', 'review', 'The suggestion shows', 0.4, 'panel'],
    ['Pull requests', 'pull', 'Its checks', 1, [600, 560, 1.4]],
    ['Time tracking', 'time', 'Bob, a developer', 0.8, 'laptop'],
    ['Eleven themes', 'settings', 'Eleven themes', 1, [720, 520, 1.35]],
    ['Plain git', 'terminal', '…and commits', 0.3, 'crane'],
  ]
  FEATURES.forEach(([name, clip, cap, after, how], i) => {
    const a = 44 + 4 * i
    if (typeof how === 'string')
      stage(a, a + 4, { name: `s-f${i}`, ...DEVICE[how](screen(clip, cap, after, { rate: 1.2 })) }, 'cut')
    else
      arrive(`#${shot(a, a + 4, { clip, cap, after, rate: 1.2, from: how, to: [how[0], how[1], how[2] * 1.06] })}`, T(a))
    // On the page itself, on the right: what matters on these pages sits on the left.
    label(a, a + 4, name, '', typeof how === 'string' ? '' : 'right')
  })

  // q72–88, the silence: one monitor in the dark, the camera drifting across its front; what's new, a bar each.
  const MOOD = { key: 0.45, rim: 1.3, top: 0.2, glow: 0.9 }
  const drift = (q0, q1, down = 0) => {
    const at = q => [+(-0.7 + 1.4 * q / 16).toFixed(3), -3.5, +(0.35 - 0.2 * q / 16 - down).toFixed(3)]
    return cam([[0, at(q0), [0, 0, -0.05 - down], 50], [q1 - q0, at(q1), [0, 0, -0.05 - down], 50]])
  }
  // Each from where its clip shows the thing: the members via acme, the confidential box ticked, a snippet made.
  const NEW = [['subgroups', 'Acme\'s members', 0.5, 'Subgroups', 'organizations within organizations'], ['confidential', '', 3.6, 'Confidential issues', 'on public repositories'], ['snippets', '', 8.6, 'Snippets', 'gists, with history']]
  NEW.forEach(([clip, cap, after, name, sub], i) => {
    const a = 72 + 4 * i
    // The last on a laptop on the floor, its screen 0.43 m lower: the camera drifts on, lower.
    const laptop = i === 2
    const device = { kind: laptop ? 'laptop' : 'monitor', ...screen(clip, cap, after, { rate: i === 2 ? 1.5 : 1.2 }), ...(laptop && { pos: [0, 0, -0.43] }) }
    stage(a, a + 4, { name: `s-new${i}`, lights: MOOD, devices: [device], camera: drift(4 * i, 4 * i + 4, laptop ? 0.4 : 0) }, i ? 'fade' : 'none')
    label(a, a + 4, name, sub, 'right')
  })
  type(72, 76, [[72, `<span class="kicker">${words('New in Kova')}</span>`]], 'top')
  stage(84, 88, { name: 's-new3', lights: MOOD, devices: [{ kind: 'monitor', ...screen('admin', 'Storage', 1), power: [[0, 1], [0.3, 0.18]] }], camera: drift(12, 16) }, 'fade')
  type(84, 88, [[84, words('One Node process.')], [85.5, words('One SQLite file.')]], 'mid')

  // q88–100: the rebuild; a desktop, a tablet and a phone in the dark, the same page on each (devices.mjs). On the
  // drop they light up, one a moment after the other. The tablet and the phone stand leaning back a little in front of
  // the monitor's corners, turned towards the camera; at the films' scale (a 27" screen 1 m high) larger than life.
  const board = screen('devices-board')
  const lit = d => [[0, 0], [T(4) + d, 0], [T(4) + d + 0.3, 1]]
  stage(88, 100, {
    name: 's-trio',
    fstop: 2.8,
    devices: [
      { kind: 'monitor', ...board, crop: crop('desk'), power: lit(0) },
      { kind: 'tablet', ...board, crop: crop('tab'), scale: 0.9, pos: [1.25, -0.7, -0.56], rot: [-10, 0, -8], power: lit(0.08) },
      { kind: 'phone', ...board, crop: crop('phone'), scale: 0.62, pos: [-1.2, -0.8, -0.72], rot: [-10, 0, 8], power: lit(0.16) },
    ],
    camera: cam([[0, [0.3, -5.7, 0.0], [0, 0, -0.3], 45], [12, [0.12, -5.1, -0.05], [0, 0, -0.3], 45]]),
  })
  type(88, 92, [[88, `${words('One container')} <span class="w accent">to run.</span>`]], 'mid')
  type(92.5, 99.5, [[92.5, `${words('On every')} <span class="w accent">screen.</span>`]], 'foot')
  fx('whoosh-cinematic', T(88), 0.25)
  fx('impact-bass-1', T(92), 0.55)

  // q100–108: closer on the tablet and the phone, the issues on each, scrolled.
  const issues = screen('devices-issues', '', 0.8)
  stage(100, 108, {
    name: 's-pair',
    fstop: 2.4,
    devices: [
      { kind: 'tablet', ...issues, crop: crop('tab'), scale: 0.9, pos: [0.36, 0, -0.56], rot: [-10, 0, -5] },
      { kind: 'phone', ...issues, crop: crop('phone'), scale: 0.62, pos: [-0.45, -0.1, -0.72], rot: [-10, 0, 6] },
    ],
    camera: cam([[0, [0.08, -2.75, -0.42], [0, 0, -0.56], 50], [8, [0.03, -2.35, -0.48], [0, 0, -0.56], 50]]),
  }, 'cut')

  // q108–120: back from one screen, full frame, to a flat wall of fifteen, all facing the camera.
  const WALL = [['board', 'Drag a card', 1], ['issues', 'An issue', 1], ['commits', 'A commit', 1], ['settings', 'Eleven themes', 3], ['review', 'Files changed', 2], ['pull', 'Pull requests', 1], ['wiki', 'The wiki', 2], ['code', 'Highlighted code', 1], ['time-report', 'The report', 2], ['admin', 'A theme', 2], ['org-board', 'The organization', 2], ['subgroups', 'They nest', 1], ['edit', 'Small changes', 2], ['notifications', '', 1], ['snippets', '', 1]]
  stage(108, 120, {
    name: 's-wall',
    fstop: 4,
    floor: false,
    lights: { key: 0.5, glow: 0 },
    // The middle one (the camera starts on it) at full size, the others smaller copies.
    devices: WALL.map(([clip, cap, after], i) => ({ kind: 'panel', ...screen(clip, cap, after, { small: i !== 7 }), pos: [+((i % 5 - 2) * 2.1).toFixed(2), 0, +((1 - Math.floor(i / 5)) * 1.17).toFixed(2)] })),
    camera: cam([[0, [0, -2.469, 0], [0, 0, 0], 50], [4, [0, -5.2, 0], [0, 0, 0], 50], [12, [0, -16.5, 0], [0, 0, 0], 50]]),
  }, 'cut')

  // q120–end: the mark comes forward out of the dark on the last fill, turning to face the camera; the end card.
  const tail = END - T(120)
  stage(120, END / BEAT, {
    name: 's-end',
    fstop: 3.2,
    lights: { key: 0.6, top: 0.5 },
    devices: [{ kind: 'logo', scale: 0.82, pos: [[0, [0, 3, 0.33]], [T(4), [0, 0, 0.33]]], rot: [[0, [0, 0, -30]], [T(4), [0, 0, 0]], [tail, [0, 0, 4]]], draw: 1, dot: 1 }],
    camera: cam([[0, [0, -6.2, 0.1], [0, 0, 0.05], 70], [tail / BEAT, [0, -5.7, 0.08], [0, 0, 0.05], 70]]),
  })
  wordmark(124, END / BEAT, 'A lightweight self-hosted git forge, with a UI people enjoy using.', { chips: ['One container', 'One SQLite file', 'AGPL-3.0'], cls: 'end' })
  js.push(`flash(0.35, 0.5, ${T(124)})`)
  fx('impact-bass-2', T(124) - 0.12, 0.55)

  css.push(`
/* A feature's name on a ground of its own: over the page itself as well as the dark. */
.label { padding: 30px 46px 36px; border-radius: 24px; background: rgba(4,6,12,.86); box-shadow: 0 24px 70px rgba(0,0,0,.4); }
.label .t { font-size: 80px; }
.label .bar { width: 56px; height: 7px; margin-bottom: 22px; }
.label .sub { color: #c8d3e6; font-size: 32px; }
.type.foot { justify-content: center; text-align: center; }
.type.foot .box { align-self: flex-end; margin-bottom: 64px; }
.type.foot .line { font-size: 76px; }
`)
}
