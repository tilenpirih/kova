// The room in the browser: room.py's meshes and its light, one lamp a texture, added up here with each lamp as bright as
// the shot says; the sky outside, the monitor's picture and the LED, which the bake left out. A frame is many renders
// from points across a lens (and across the shutter's time), added up: real depth of field, motion blur and
// smooth edges, all from one loop. film.mjs opens this page and asks for frames: `await draw(shot, seconds)`.
import * as THREE from 'three'
import { EXRLoader } from 'three/addons/loaders/EXRLoader.js'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { SHOTS } from './shots.js'

const LAMPS = ['moon', 'dawn', 'screen', 'glow', 'led']
const query = new URLSearchParams(location.search)
const [W, H] = [Number(query.get('w') ?? 1920), Number(query.get('h') ?? 1080)]
const SAMPLES = Number(query.get('samples') ?? 24)
const FROM = query.get('from') ?? 'room'
/** Blender's z-up metres → glTF's y-up. */
const at = ([x, y, z]) => new THREE.Vector3(x, z, -y)

const renderer = new THREE.WebGLRenderer({ antialias: false, preserveDrawingBuffer: true, powerPreference: 'high-performance' })
renderer.setSize(W, H, false)
renderer.outputColorSpace = THREE.LinearSRGBColorSpace // the last pass writes sRGB itself
renderer.autoClear = false
document.body.append(renderer.domElement)

const scene = new THREE.Scene()
const camera = new THREE.PerspectiveCamera(30, W / H, 0.01, 60)
const level = Object.fromEntries(LAMPS.map(l => [l, { value: 0 }]))
const shared = { dawn: { value: 0 }, time: { value: 0 }, led: { value: 0 }, lit: { value: 0 } }

const NOISE = `
float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
float fbm(vec2 p) { float s = 0., a = .5; for (int i = 0; i < 5; i++) { s += a * noise(p); p = p * 2.03 + 7.1; a *= .5; } return s; }
`

/** Colour × (each lamp's light × how far up it is), and a little shine where a thing is polished. */
function painted(material, maps, part) {
  // The LED's own light on the server's face drowned the mark round it.
  const own = part === 'server' ? { led: 0.16 } : {}
  const wood = material.name.startsWith('oak') || material.name === 'floor'
  const shine = { 'oak': 0.10, 'metal': 0.10, 'black': 0.16, 'mug': 0.20, 'white': 0.06, 'blue': 0.22, 'mark': 0.1, 'pot': 0.06, 'leaf': 0.10, 'leaf-light': 0.10, 'leaf-dark': 0.10 }[material.name] ?? 0
  return new THREE.ShaderMaterial({
    side: THREE.DoubleSide,
    uniforms: {
      colour: { value: material.color },
      ...Object.fromEntries(LAMPS.flatMap(l => [[`map_${l}`, { value: maps[l] }], [`up_${l}`, level[l]]])),
    },
    vertexShader: `varying vec2 vUv; varying vec3 vAt, vN; void main() { vUv = vec2(uv.x, 1. - uv.y); vAt = position; vN = normal; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`,
    fragmentShader: `varying vec2 vUv; varying vec3 vAt, vN; uniform vec3 colour;
${LAMPS.map(l => `uniform sampler2D map_${l}; uniform float up_${l};`).join('\n')}
${NOISE}
void main() {
  vec3 light = ${LAMPS.map(l => `${(own[l] ?? 1).toFixed(2)} * up_${l} * texture2D(map_${l}, vUv).rgb`).join(' + ')};
  vec3 c = colour;
  ${wood ? `float grain = fbm(vec2(vAt.x * 2.2, vAt.z * 38. + fbm(vAt.xz * 3.) * 3.)); float line = fbm(vec2(vAt.x * 6., vAt.z * 160.)); c *= .74 + .42 * grain + .12 * (line - .5);` : ''}
  vec3 n = normalize(vN); vec3 v = normalize(cameraPosition - vAt); if (dot(n, v) < 0.) n = -n;
  float rim = pow(1. - max(dot(n, v), 0.), 4.);
  vec3 col = c * light + ${shine.toFixed(2)} * (0.25 + rim * 2.) * light;
  gl_FragColor = vec4(max(col, 0.), 1.);
}`,
  })
}

// What's outside: a sky from night to sunrise, hills, a town whose windows go out as it gets light.
const outside = new THREE.Mesh(new THREE.PlaneGeometry(26, 15), new THREE.ShaderMaterial({
  uniforms: shared,
  vertexShader: `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`,
  fragmentShader: `varying vec2 vUv; uniform float dawn, time; ${NOISE}
void main() {
  vec2 p = (vUv - .5) * vec2(26., 15.); // metres
  float h = clamp((p.y + 1.2) / 6.5, 0., 1.);
  vec3 night = mix(vec3(.030, .055, .140), vec3(.006, .010, .035), pow(h, .6));
  vec3 rise = mix(mix(vec3(1.9, .82, .34), vec3(1.05, .55, .55), smoothstep(0., .34, h)), vec3(.32, .42, .72), smoothstep(.25, .95, h));
  vec3 c = mix(night, rise, dawn);
  float cloud = smoothstep(.45, .8, fbm(vec2(p.x * .35 + time * .01, p.y * 1.3)));
  c = mix(c, mix(night * 1.9, vec3(1.7, .80, .55), dawn), cloud * .5 * (1. - h * .4));
  vec2 cell = floor(p * 9.), q = fract(p * 9.) - .5;
  float star = step(.975, hash(cell)) * smoothstep(.16, .0, length(q - (vec2(hash(cell + 3.), hash(cell + 5.)) - .5) * .6));
  c += star * vec3(.55, .65, 1.) * (1. - dawn) * h * .9;
  for (int i = 0; i < 3; i++) { // three ridges, the nearest last
    float f = float(i), top = -1.0 - f * .75 + (fbm(vec2(p.x * (.16 + f * .1) + f * 11., f)) - .5) * (2.2 - f * .5);
    float in_ = smoothstep(.03, -.03, p.y - top);
    vec3 hill = mix(vec3(.010, .017, .040) * (1.7 - f * .5), mix(vec3(.62, .34, .32), vec3(.10, .085, .11), f / 2.), dawn);
    c = mix(c, hill, in_);
    if (i > 0) { // the town: lit windows, a few to a street
      vec2 g = p * vec2(5.5, 9.), id = floor(g), r = fract(g) - .5;
      float lit = step(.86, hash(id + f * 17.)) * smoothstep(.0, -.5, p.y - top) * smoothstep(-1.9 - f, -1.2, p.y - top);
      c += in_ * lit * smoothstep(.22, .1, max(abs(r.x), abs(r.y))) * vec3(1.5, .85, .38) * (1. - dawn * .85) * (.4 + hash(id + 9.));
    }
  }
  gl_FragColor = vec4(c, 1.);
}`,
}))
outside.position.set(-6.5, 2.6, -11)
scene.add(outside)

let screen, screenMaterial
const pictures = {}
async function load() {
  const exr = new EXRLoader()
  const parts = {}
  await Promise.all(['shell', 'props', 'server'].flatMap(part => LAMPS.map(async lamp => {
    const t = await exr.loadAsync(`/work/${FROM}/light-${lamp}-${part}.exr`)
    t.minFilter = t.magFilter = THREE.LinearFilter
    t.generateMipmaps = false
    ;(parts[part] ??= {})[lamp] = t
  })))
  const { scene: room } = await new GLTFLoader().loadAsync(`/work/${FROM}/room.glb`)
  room.updateMatrixWorld(true)
  const meshes = []
  room.traverse(o => o.isMesh && meshes.push(o))
  for (const o of meshes) {
    // Into the room's own metres, so a shader's `position` is where a thing is.
    o.geometry.applyMatrix4(o.matrixWorld)
    const part = ['shell', 'props', 'server'].find(p => [o.name, o.parent?.name].some(n => n === p || n?.startsWith(`${p}_`)))
    const name = o.material.name
    let material
    if (o.name.startsWith('screen') || o.parent?.name === 'screen') {
      screenMaterial = material = new THREE.ShaderMaterial({
        uniforms: { ...shared, picture: { value: null }, next: { value: null }, turn: { value: 0 } },
        vertexShader: `varying vec2 vUv; void main() { vUv = vec2(uv.x, 1. - uv.y); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`,
        // Off, a dark glass with the window's light across it; on, its picture as bright as white paper is to this eye.
        fragmentShader: `varying vec2 vUv; uniform sampler2D picture, next; uniform float lit, dawn, turn;
void main() { vec3 c = mix(texture2D(picture, vUv).rgb, texture2D(next, vUv).rgb, turn); c = pow(c, vec3(2.2));
  float sheen = smoothstep(.9, .0, length((vUv - vec2(.05, .8)) * vec2(1.3, 1.)));
  gl_FragColor = vec4(c * lit * 1.0 + vec3(.010, .017, .034) * (.35 + sheen) * (1. - lit * .8), 1.); }`,
      })
      screen = o
    }
    else if (name === 'led') {
      material = new THREE.ShaderMaterial({
        uniforms: shared,
        vertexShader: `varying vec3 vN; void main() { vN = normal; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`,
        fragmentShader: `varying vec3 vN; uniform float led, dawn; void main() { gl_FragColor = vec4(vec3(1., .235, .035) * (led * 2.3 + .012 + dawn * .2), 1.); }`,
      })
    }
    else {
      material = painted(o.material, parts[part], part)
    }
    scene.add(new THREE.Mesh(o.geometry, material))
  }
  if (!screen)
    throw new Error(`no screen among ${meshes.map(m => m.name)}`)
  const names = [...new Set(Object.values(SHOTS).flatMap(s => s.pictures ?? []))]
  await Promise.all(names.map(async n => {
    pictures[n] = await new THREE.TextureLoader().loadAsync(`/work/${n}`)
    pictures[n].colorSpace = THREE.NoColorSpace
    pictures[n].anisotropy = 16
  }))
  pictures.black = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1)
  pictures.black.needsUpdate = true
}

// ─── a frame ───

const target = (w, h, type = THREE.HalfFloatType) => new THREE.WebGLRenderTarget(w, h, { type, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false })
const one = new THREE.WebGLRenderTarget(W, H, { type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter })
const sum = target(W, H, THREE.FloatType)
const flat = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1)
const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2))
const full = new THREE.Scene().add(quad)
const VERT = `varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }`
const pass = (uniforms, body, extra = {}) => new THREE.ShaderMaterial({ uniforms: Object.fromEntries(Object.entries(uniforms).map(([k, value]) => [k, { value }])), vertexShader: VERT, fragmentShader: body, depthTest: false, depthWrite: false, ...extra })
function run(material, to, values = {}) {
  for (const [k, v] of Object.entries(values))
    material.uniforms[k].value = v
  quad.material = material
  renderer.setRenderTarget(to)
  renderer.render(full, flat)
}
// Clamped, or one bright pixel seen from one point of the lens sparkles.
const add = pass({ map: null, share: 1 }, `varying vec2 vUv; uniform sampler2D map; uniform float share; void main() { gl_FragColor = vec4(min(texture2D(map, vUv).rgb, 12.) * share, 1.); }`, { blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, transparent: true })
const bright = pass({ map: null }, `varying vec2 vUv; uniform sampler2D map; void main() { vec3 c = texture2D(map, vUv).rgb; float l = max(c.r, max(c.g, c.b)); gl_FragColor = vec4(c * smoothstep(.55, 1.6, l), 1.); }`)
const blur = pass({ map: null, step_: new THREE.Vector2() }, `varying vec2 vUv; uniform sampler2D map; uniform vec2 step_; void main() { vec3 c = vec3(0.); float s = 0.; for (int i = -8; i <= 8; i++) { float w = exp(-float(i * i) / 22.); c += w * texture2D(map, vUv + float(i) * step_).rgb; s += w; } gl_FragColor = vec4(c / s, 1.); }`)
const LEVELS = [2, 4, 8, 16, 32].map(d => [target(Math.ceil(W / d), Math.ceil(H / d)), target(Math.ceil(W / d), Math.ceil(H / d))])
const last = pass({ map: null, b0: null, b1: null, b2: null, b3: null, b4: null, bloom: 0.5, exposure: 1, seed: 0, veil: 0, plain: 0, size: new THREE.Vector2(W, H) }, `varying vec2 vUv;
uniform sampler2D map, b0, b1, b2, b3, b4; uniform float bloom, exposure, seed, veil, plain; uniform vec2 size;
${NOISE}
// AgX (Troy Sobotka's, as three.js has it): bright colours go pale, not neon.
vec3 agx(vec3 c) {
  c = mat3(.8424790622530940, .0423282422610123, .0423756549057051, .0784335999999992, .8784686364697720, .0784336, .0792237451477643, .0791661274605434, .8791429737931040) * c;
  c = clamp((log2(max(c, 1e-10)) + 12.47393) / 16.5, 0., 1.);
  vec3 a = c * c, b = a * a;
  c = 15.5 * b * a - 40.14 * b * c + 31.96 * b - 6.868 * a * c + .4298 * a + .1191 * c - .00232;
  float l = dot(c, vec3(.2126, .7152, .0722)); c = pow(max(c, 0.), vec3(1.12)); c = l + 1.18 * (c - l); // a little punch
  return max(mat3(1.19687900512017, -.0528968517574562, -.0529716355144438, -.0980208811401368, 1.15190312990417, -.0980434501171241, -.0990297440797205, -.0989611768448433, 1.15107367264116) * c, 0.);
}
void main() {
  vec3 c = texture2D(map, vUv).rgb;
  vec3 g = texture2D(b0, vUv).rgb * .30 + texture2D(b1, vUv).rgb * .26 + texture2D(b2, vUv).rgb * .20 + texture2D(b3, vUv).rgb * .14 + texture2D(b4, vUv).rgb * .10;
  c = (c + g * bloom) * exposure;
  vec2 p = (vUv - .5) * vec2(size.x / size.y, 1.);
  c *= 1. - .34 * veil * smoothstep(.45, 1.15, length(p));
  // plain: what's on the monitor exactly as it is on a screen, for the cut to the picture itself.
  c = mix(agx(c), pow(clamp(texture2D(map, vUv).rgb, 0., 1.), vec3(1. / 2.2)), plain);
  vec2 px = floor(vUv * size / (size.y / 1080.));
  float n = hash(px + seed) + hash(px * 1.7 + seed + 11.) - 1.; // grain, which also keeps the night from banding
  c += n * mix(.016, .006, clamp(c.g * 2., 0., 1.)) * (1. - plain);
  gl_FragColor = vec4(c, 1.);
}`)

const lens = Array.from({ length: SAMPLES }, (_, i) => { // points evenly over a disc
  const r = Math.sqrt((i + 0.5) / SAMPLES)
  const a = i * 2.399963
  return [r * Math.cos(a), r * Math.sin(a), ((i * 0.754878) % 1) - 0.5, ((i * 0.569840) % 1) - 0.5, (i + 0.5) / SAMPLES]
})
/** What a shot says at a moment: the camera (Blender's metres), what's up, what's on the screen. */
function pose(shot, t) {
  const s = shot.at(Math.max(0, t))
  for (const l of LAMPS)
    level[l].value = s.up[l] ?? 0
  shared.dawn.value = s.dawn ?? 0
  shared.led.value = s.led ?? s.up.led ?? 0
  shared.lit.value = s.lit ?? s.up.screen ?? 0
  shared.time.value = t
  const u = screenMaterial.uniforms
  u.picture.value = pictures[s.picture] ?? pictures.black
  u.next.value = pictures[s.next] ?? pictures.black
  u.turn.value = s.turn ?? 0
  camera.fov = s.fov
  camera.updateProjectionMatrix()
  camera.position.copy(at(s.from))
  camera.up.set(Math.sin(s.roll ?? 0), Math.cos(s.roll ?? 0), 0)
  camera.lookAt(at(s.to))
  camera.updateMatrixWorld()
  return s
}

const right = new THREE.Vector3()
const up = new THREE.Vector3()
window.draw = (name, t, frame = 0) => {
  const shot = SHOTS[name]
  renderer.setRenderTarget(sum)
  renderer.setClearColor(0, 0)
  renderer.clear()
  let s
  for (const [lx, ly, px, py, when] of lens) {
    s = pose(shot, t + (when - 0.5) / 60 * (shot.shutter ?? 0.6))
    const e = camera.projectionMatrix.elements
    const [r, f] = [s.aperture ?? 0, s.focus ?? camera.position.distanceTo(at(s.to))]
    right.setFromMatrixColumn(camera.matrixWorld, 0)
    up.setFromMatrixColumn(camera.matrixWorld, 1)
    camera.position.addScaledVector(right, lx * r).addScaledVector(up, ly * r)
    e[8] -= e[0] * lx * r / f - 2 * px / W
    e[9] -= e[5] * ly * r / f - 2 * py / H
    camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert()
    camera.updateMatrixWorld()
    renderer.setRenderTarget(one)
    renderer.setClearColor(0, 1)
    renderer.clear()
    renderer.render(scene, camera)
    run(add, sum, { map: one.texture, share: 1 / SAMPLES })
  }
  run(bright, LEVELS[0][0], { map: sum.texture })
  LEVELS.forEach(([a, b], i) => {
    const from = i ? LEVELS[i - 1][0] : a
    run(blur, b, { map: from.texture, step_: new THREE.Vector2(1.2 / b.width, 0) })
    run(blur, a, { map: b.texture, step_: new THREE.Vector2(0, 1.2 / a.height) })
  })
  run(last, null, { map: sum.texture, ...Object.fromEntries(LEVELS.map(([a], i) => [`b${i}`, a.texture])), bloom: s.bloom ?? 0.6, exposure: s.exposure ?? 1, seed: frame % 97, veil: s.veil ?? 1, plain: s.plain ?? 0 })
}
window.png = async () => {
  const blob = await new Promise(resolve => renderer.domElement.toBlob(resolve, 'image/png'))
  const bytes = new Uint8Array(await blob.arrayBuffer())
  let text = ''
  for (let i = 0; i < bytes.length; i += 32768)
    text += String.fromCharCode(...bytes.subarray(i, i + 32768))
  return btoa(text)
}
await load()
window.ready = true
