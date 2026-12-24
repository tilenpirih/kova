// The films' sound and the HyperFrames CLI that makes them. The narrator: each caption read out by Kokoro,
// HyperFrames' local voice (offline, no account), one WAV per line in .work/voice, cached by voice and text; lib.mjs
// holds the page until a line has been said, pretty.mjs lays the lines into the film. The music, from Jamendo.
//   VOICE=af_heart …    another voice (hyperframes tts --list)
//   NARRATE=0 …         no voice
import { execFile, spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { promisify } from 'node:util'

const exec = promisify(execFile)
const WORK = new URL('./.work/', import.meta.url).pathname
// The CLI lives apart from the app's dependencies: its puppeteer needs a pin (see below).
export const CLI = `${WORK}hf-cli/`
const VERSION = '0.8.193'
const VENV = `${WORK}tts-venv/`
const DIR = `${WORK}voice/`
const VOICE = process.env.VOICE ?? 'am_michael'
export const NARRATE = process.env.NARRATE !== '0'
/** The films' size: 1080p, RES=4k for a master, RES=720p for a quick look. */
export const RES = ['4k', '720p'].includes(process.env.RES) ? process.env.RES : '1080p'
/** A line starts this long after its caption: the caption is in before the voice. */
export const VOICE_AT = 0.15

export const hfEnv = {
  ...process.env,
  HYPERFRAMES_NO_TELEMETRY: '1',
  HYPERFRAMES_NO_UPDATE_CHECK: '1',
  HYPERFRAMES_SKIP_SKILLS: '1',
  // Every frame of every clip is extracted: GBs, so on disk, not in /tmp (tmpfs).
  HYPERFRAMES_EXTRACT_CACHE_DIR: `${WORK}hf-cache`,
  HYPERFRAMES_PYTHON: `${VENV}bin/python`,
}

export function installCli() {
  const pkg = `${CLI}node_modules/hyperframes/package.json`
  if (existsSync(pkg) && JSON.parse(readFileSync(pkg, 'utf8')).version === VERSION)
    return
  mkdirSync(CLI, { recursive: true })
  writeFileSync(`${CLI}package.json`, JSON.stringify({ private: true, devDependencies: { hyperframes: VERSION } }))
  writeFileSync(`${CLI}pnpm-workspace.yaml`, `trustPolicy: no-downgrade
overrides:
  # puppeteer-core 25.13+ needs chromium-bidi 157.x, published without the provenance 13–17.x had: pnpm calls it a takeover risk
  puppeteer-core: 25.12.0
allowBuilds:
  esbuild: true
`)
  sh('pnpm', ['install'], { cwd: CLI })
}

/** The CLI, Kokoro's Python packages and its model, before anything records: none of it may stall a clip. */
export async function prepareVoice() {
  installCli()
  // onnxruntime's wheels lag new Pythons: uv brings a Python they exist for.
  if (!existsSync(`${VENV}bin/python`))
    sh('uv', ['venv', '-q', '--python', '3.12', VENV])
  sh('uv', ['pip', 'install', '-q', '--python', `${VENV}bin/python`, 'kokoro-onnx', 'soundfile'])
  // The first line downloads the model.
  await speak('Ready.')
}

// What the narrator says where reading the caption's text as is would sound wrong.
const SPOKEN = [
  [/^…|\/…/g, ''],
  [/Ctrl\+/g, 'Control '],
  [/#(\d+)/g, 'number $1'],
  [/@(\w)/g, 'at $1'],
  [/(\w)\/(?=[\w*])/g, '$1 slash '],
  [/\*/g, 'star'],
  [/ \+(?= )/g, ' plus'],
  [/\bci\b/g, 'C I'],
  [/README/g, 'read-me'],
  [/CODEOWNERS/g, 'code owners'],
  [/⋯/g, 'dots'],
  [/\bgit gc\b/g, 'git G C'],
]
export const spoken = text => SPOKEN.reduce((s, [re, to]) => s.replace(re, to), text).trim()

const lines = new Map()
/** A line said: its WAV and how long it lasts, or null if Kokoro failed (a missing line mustn't end a recording). */
export function speak(text) {
  const said = spoken(text)
  const file = `${DIR}${createHash('sha1').update(`${VOICE}\n${said}`).digest('hex').slice(0, 16)}.wav`
  if (!lines.has(file)) {
    lines.set(file, (async () => {
      if (!existsSync(file)) {
        mkdirSync(DIR, { recursive: true })
        // nice: while recording, Chrome and ffmpeg come first.
        await exec('nice', ['-n', '15', `${CLI}node_modules/.bin/hyperframes`, 'tts', said, '-v', VOICE, '-o', `${file}.part.wav`], { env: hfEnv })
        renameSync(`${file}.part.wav`, file)
      }
      const { stdout } = await exec('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', file])
      return { file, duration: Number(stdout) }
    })().catch(error => {
      console.warn(`no voice for "${said}": ${error.message}`)
      return null
    }))
  }
  return lines.get(file)
}

// Under CC BY: credit is the line the film's description needs. The trailer's track was picked by measuring
// (hyperframes audio, beat_this for its beats): it holds a steady 125 BPM, starts thin, explodes, stops dead and
// explodes again, which trailer.mjs is cut to. The bed: three lounge pieces, live instruments rather than synth pads
// (the first bed, "Teacher Chillout", sounded like space), each as steady as a bed should be (2–4 LU of loudness range),
// one after another as long as the tour, so it never loops.
const MACLEOD = 'https://incompetech.com/music/royalty-free/mp3-royaltyfree/'
const CC_BY_4 = 'licensed under CC BY 4.0: https://creativecommons.org/licenses/by/4.0/'
const TRACKS = {
  bed: { file: 'bed-lounge.mp3', parts: ['Airport Lounge', 'Backbay Lounge', 'Bossa Antigua'], credit: `Music: "Airport Lounge", "Backbay Lounge" and "Bossa Antigua" by Kevin MacLeod (incompetech.com), ${CC_BY_4}` },
  trailer: { file: 'furious-freak.mp3', url: `${MACLEOD}Furious%20Freak.mp3`, credit: `Music: "Furious Freak" by Kevin MacLeod (incompetech.com), ${CC_BY_4}` },
}
export function track(name) {
  const { file, url, parts, credit } = TRACKS[name]
  const path = `${WORK}music/${file}`
  if (!existsSync(path))
    parts ? medley(path, parts) : download(url, path)
  return { file: path, credit }
}
function download(url, path) {
  if (existsSync(path))
    return
  mkdirSync(`${WORK}music`, { recursive: true })
  sh('curl', ['-sfL', '--max-time', '300', '-o', `${path}.part`, url])
  renameSync(`${path}.part`, path)
}
/** MacLeod pieces one after another, each at -15 LUFS (where pretty.mjs expects its bed), crossfaded over 6 s. */
function medley(path, names) {
  const files = names.map(n => `${WORK}music/${n}.mp3`)
  names.forEach((n, i) => download(`${MACLEOD}${encodeURIComponent(n)}.mp3`, files[i]))
  const gain = files.map(f => {
    const { stderr } = spawnSync('ffmpeg', ['-hide_banner', '-i', f, '-af', 'loudnorm=print_format=json', '-f', 'null', '-'], { encoding: 'utf8' })
    return -15 - JSON.parse(stderr.slice(stderr.lastIndexOf('{'), stderr.lastIndexOf('}') + 1)).input_i
  })
  // Raised that much, the quieter pieces peak past full scale: a limiter keeps them 1 dB under it.
  const level = files.map((_, i) => `[${i}:a]volume=${gain[i].toFixed(2)}dB,alimiter=limit=0.89:level=disabled[l${i}]`)
  const joins = files.slice(1).map((_, i) => `[${i ? `x${i}` : 'l0'}][l${i + 1}]acrossfade=d=6:c1=tri:c2=tri${i === files.length - 2 ? '' : `[x${i + 1}]`}`)
  sh('ffmpeg', ['-v', 'error', '-y', ...files.flatMap(f => ['-i', f]), '-filter_complex', [...level, ...joins].join(';'), '-ar', '48000', '-b:a', '256k', `${path}.part.mp3`])
  renameSync(`${path}.part.mp3`, path)
}

/**
 * A hyperframes command on a project folder. With none, the master: 1080p (RES=4k for 4K), 60 fps, into `video`, then
 * as loud as YouTube plays it (-14 LUFS: it turns louder films down, never quieter ones up).
 *   GPU=0   encode with x264 on the CPU instead of the GPU
 */
export function hyperframes(project, video, [command = 'render', ...args]) {
  const env = { ...hfEnv }
  // Playwright's chrome-headless-shell: system Chrome can't do the fast BeginFrame capture.
  const pw = `${homedir()}/.cache/ms-playwright/`
  const shell = existsSync(pw) && readdirSync(pw).filter(d => d.startsWith('chromium_headless_shell-')).sort((a, b) => a.localeCompare(b, 'en', { numeric: true })).at(-1)
  if (shell)
    env.HYPERFRAMES_BROWSER_PATH = `${pw}${shell}/chrome-headless-shell-linux64/chrome-headless-shell`
  // At 4K Chrome renders the composition at device scale 2, so the 2880 px recordings keep their detail; PNG frames
  // from the clips (JPEG blurred small text). Encoded on the GPU (VAAPI, NVENC … whichever ffmpeg can use; Chrome draws on
  // it already): x264 at 4K kept every core busy. Its constant QP 18 keeps small text crisp at a sane size for a
  // master; GPU=0 encodes with x264 at CRF 14 instead.
  const master = command === 'render' && args.length === 0
  if (master)
    args.push('--output', video, '--resolution', RES, '--video-frame-format', 'png', ...(process.env.GPU !== '0' ? ['--gpu', '--crf', '18'] : ['--crf', '14']))
  sh(`${CLI}node_modules/.bin/hyperframes`, [command, project, ...args], { env })
  if (master) {
    loudness(video)
    // Every frame of every clip as PNG: 30 GB after the 4K trailers. Worth keeping between snapshots, not after a master.
    rmSync(hfEnv.HYPERFRAMES_EXTRACT_CACHE_DIR, { recursive: true, force: true })
  }
}

/**
 * The film's sound at -14 LUFS, the picture as it is: measured, then one gain for the whole film, so the mix stays as
 * it was made. Not loudnorm's second pass: asked for linear=true it quietly goes dynamic when the film's loudness range
 * is wider than its LRA target, and the trailer's is (a thin opening, two drops, a dead stop), so it rode the gain and
 * dipped the music 6 dB on each drop. A limiter at -2.5 dB, which AAC overshoots by about a dB, keeps peaks under -1 dB
 * true peak.
 */
export function loudness(video) {
  const { stderr } = spawnSync('ffmpeg', ['-hide_banner', '-i', video, '-vn', '-af', 'loudnorm=print_format=json', '-f', 'null', '-'], { encoding: 'utf8' })
  const gain = -14 - JSON.parse(stderr.slice(stderr.lastIndexOf('{'), stderr.lastIndexOf('}') + 1)).input_i
  const loud = video.replace(/\.mp4$/, '-loud.mp4')
  sh('ffmpeg', ['-v', 'error', '-y', '-i', video, '-c:v', 'copy', '-af', `volume=${gain.toFixed(2)}dB,alimiter=limit=0.75:level=disabled`, '-c:a', 'aac', '-b:a', '192k', '-movflags', '+faststart', loud])
  renameSync(loud, video)
}

function sh(cmd, args, options) {
  const { status } = spawnSync(cmd, args, { stdio: 'inherit', ...options })
  if (status)
    process.exit(status)
}

// node sound.mjs: checks the narrator's text for captions it changes; to hear one: VOICE=… node sound.mjs "text"
if (import.meta.url === `file://${process.argv[1]}`) {
  const checks = {
    'acme/kova is Kova\'s own source': 'acme slash kova is Kova\'s own source',
    'Ctrl+K goes anywhere. Ctrl+Enter sends.': 'Control K goes anywhere. Control Enter sends.',
    '"Fixes #2" closed it, @name for a person': '"Fixes number 2" closed it, at name for a person',
    'Its repositories live at acme/clients/…: in URLs': 'Its repositories live at acme slash clients: in URLs',
    'a green ci/test. Patterns like release/* too.': 'a green C I slash test. Patterns like release slash star too.',
    'Drag the gutter\'s + over several lines. The + in the gutter': 'Drag the gutter\'s plus over several lines. The plus in the gutter',
    '…and commits it': 'and commits it',
    'wait in its ⋯ menu': 'wait in its dots menu',
  }
  for (const [text, want] of Object.entries(checks)) {
    if (spoken(text) !== want)
      throw new Error(`spoken("${text}") = "${spoken(text)}", not "${want}"`)
  }
  if (process.argv[2])
    console.log(await speak(process.argv[2]))
  else
    console.log('spoken(): ok')
}
