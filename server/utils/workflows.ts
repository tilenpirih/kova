import type { Matcher, Piece } from './glob.ts'
import { parse, stringify } from 'yaml'
import { fill, isTrue } from './expressions.ts'
import { ANYTHING, char, FOLDERS, IN_NAME, matcher, maybe, oneOf, repeated } from './glob.ts'

// GitHub Actions workflows, as far as the server's part goes: which events start one, and its jobs, each matrix
// combination one job, each sent to a runner as a workflow of its own (what Gitea's jobparser does). The runner
// (act) does the rest: expressions in steps, containers, actions. server/utils/actions.ts stores and schedules them.
// No Nitro auto-imports in this file: test/workflows.test.ts runs it with plain node.

export const WORKFLOW_DIRS = ['.forgejo/workflows', '.gitea/workflows', '.github/workflows']

type Filters = Record<string, string[] | string | null | undefined>
export interface Workflow { name: string, on: Record<string, Filters | null>, raw: Record<string, any> }

const list = (v: unknown) => v == null ? undefined : (Array.isArray(v) ? v : [v]).map(String)

/** A workflow file, or why it isn't one (`null`: too big to read). */
export function parseWorkflow(text: string | null, file: string): Workflow | { error: string } {
  if (text === null)
    return { error: 'Workflow files are too big: 1 MB in all, at most' }
  let raw: any
  try {
    raw = parse(text)
  }
  catch (error) {
    return { error: (error as Error).message }
  }
  if (!raw || typeof raw !== 'object' || !raw.jobs || typeof raw.jobs !== 'object')
    return { error: 'No jobs' }
  const error = tooMuch(raw.jobs, text.length)
  if (error)
    return { error }
  // YAML 1.1 read `on:` as true; the yaml package reads 1.2, where it's the key "on".
  const on = raw.on ?? raw.true
  const events: Workflow['on'] = typeof on === 'string'
    ? { [on]: null }
    : Array.isArray(on) ? Object.fromEntries(on.map(e => [String(e), null])) : on && typeof on === 'object' ? on : {}
  return { name: String(raw.name || file.split('/').pop()!.replace(/\.ya?ml$/, '')), on: events, raw }
}

/**
 * Why a workflow's jobs couldn't run: more of them than a server can plan (a matrix of ten lists of ten is ten billion,
 * so it's counted before it's multiplied out), or ones that wait for each other for good.
 */
function tooMuch(jobs: Record<string, any>, size: number) {
  let total = 0
  for (const [key, job] of Object.entries(jobs)) {
    const matrix = job?.strategy?.matrix
    const { include, exclude, ...axes } = matrix && typeof matrix === 'object' ? matrix as Record<string, unknown> : {}
    const rules = [include, exclude].flatMap(r => Array.isArray(r) ? r : []).reduce((n, rule) => n + Object.keys(rule ?? {}).length + 1, 0)
    const most = Object.values(axes).reduce<number>((n, values) => n * (Array.isArray(values) ? values.length || 1 : 1), 1)
    const count = most * (1 + rules + Object.keys(axes).length ** 2) > 100_000 ? Infinity : matrixCombinations(matrix).length
    if (count > 256)
      return `${key}: a matrix makes 256 jobs at most`
    total += count
  }
  // Each job is stored as a workflow of its own.
  if (total > 1000 || total * size > 32 * 1024 * 1024)
    return `Too many jobs: ${total}`
  const waiting = new Set(Object.keys(jobs))
  for (let before = Infinity; waiting.size < before;) {
    before = waiting.size
    for (const key of waiting) {
      if (!list(jobs[key]?.needs)?.some(n => waiting.has(n)))
        waiting.delete(key)
    }
  }
  if (waiting.size)
    return `Jobs that need each other: ${[...waiting].slice(0, 10).join(', ')}`
}

/**
 * GitHub's filter patterns: `*` anything but `/`, `**` anything (`**\/x` also x at the top), `?` none or one of the
 * character before it, `+` one or more of it, `[ab0-9]` one of those, `\` takes the next character as it is.
 */
export function filterPattern(pattern: string): Matcher {
  // One entry per thing matched, so a `?` or `+` has something to count.
  const pieces: Piece[] = []
  try {
    for (let i = 0; i < pattern.length; i++) {
      const c = pattern[i]!
      if (c === '*' && pattern[i + 1] === '*') {
        i++
        if (pattern[i + 1] === '/' && (i === 1 || pattern[i - 2] === '/')) {
          pieces.push(FOLDERS)
          i++
        }
        else {
          pieces.push(ANYTHING)
        }
      }
      else if (c === '*') {
        pieces.push(IN_NAME)
      }
      else if ((c === '?' || c === '+') && pieces.length) {
        pieces.push(c === '?' ? maybe(pieces.pop()!) : repeated(pieces.pop()!))
      }
      else if (c === '[' && pattern.indexOf(']', i) > i) {
        const end = pattern.indexOf(']', i)
        pieces.push(oneOf(pattern.slice(i, end + 1)))
        i = end
      }
      else {
        if (c === '\\' && i + 1 < pattern.length)
          i++
        pieces.push(char(pattern[i]!))
      }
    }
    if (pieces.length <= 1000)
      return matcher(pieces)
  }
  catch {}
  // Not a pattern after all (`[z-a]`, or past belief): the name as written.
  return { test: text => text === pattern }
}

/** A list of patterns, `!` ones taking back what earlier ones matched (GitHub's rule): whether `value` is in. */
function matchesList(patterns: string[], value: string) {
  let hit = false
  for (const p of patterns) {
    if (p.startsWith('!'))
      hit = hit && !filterPattern(p.slice(1)).test(value)
    else
      hit = hit || filterPattern(p).test(value)
  }
  return hit
}

/** Whether an include/ignore pair lets `value` through (no filter: yes). */
function passes(filters: Filters, key: string, value: string) {
  const include = list(filters[key])
  const ignore = list(filters[`${key}-ignore`])
  if (include)
    return matchesList(include, value)
  if (ignore)
    return !matchesList(ignore, value)
  return true
}

/** A workflow's `schedule:` crons (`- cron: '30 5 * * 1-5'`). */
export function schedules(workflow: Workflow): string[] {
  const entries = workflow.on.schedule as unknown
  return (Array.isArray(entries) ? entries : []).map(e => e && typeof e === 'object' ? String((e as { cron?: unknown }).cron ?? '') : '').filter(Boolean)
}

// Each field's range, and the names cron takes for months and weekdays.
const CRON_FIELDS = [[0, 59], [0, 23], [1, 31], [1, 12], [0, 7]] as const
const CRON_NAMES = [[], [], [], ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'], ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat']]

/** The values a cron field allows (`*`, `5`, `1-5`, `*\/15`, `mon-fri`, lists of those), or undefined if it's not one. */
function cronField(text: string, i: number): Set<number> | undefined {
  const [min, max] = CRON_FIELDS[i]!
  const value = (v: string) => {
    const named = CRON_NAMES[i]!.indexOf(v.toLowerCase())
    const n = named >= 0 ? named + (i === 3 ? 1 : 0) : /^\d+$/.test(v) ? Number(v) : Number.NaN
    return n >= min && n <= max ? n : Number.NaN
  }
  const out = new Set<number>()
  for (const part of text.split(',')) {
    const [range = '', stepText] = part.split('/')
    const step = stepText === undefined ? 1 : /^\d+$/.test(stepText) ? Number(stepText) : 0
    const [from, to] = range === '*' ? [min, max] : range.includes('-') ? range.split('-').map(value) : [value(range), stepText === undefined ? value(range) : max]
    if (!step || Number.isNaN(from) || Number.isNaN(to) || from! > to!)
      return
    for (let n = from!; n <= to!; n += step)
      out.add(i === 4 && n === 7 ? 0 : n)
  }
  return out
}

/**
 * Whether a cron expression (five fields, as GitHub takes them, in UTC) names this minute. With both a day of the month
 * and a weekday given, either one does, as cron has it. A malformed one never does.
 */
export function cronMatches(expression: string, at: Date) {
  const texts = expression.trim().split(/\s+/)
  const fields = texts.length === 5 ? texts.map(cronField) : []
  if (fields.length !== 5 || fields.some(f => !f))
    return false
  const [minute, hour, day, month, weekday] = fields as Set<number>[]
  // Vixie cron's rule: a field starting with * (`*`, `*/2`) doesn't restrict the day.
  const dayRestricted = !texts[2]!.startsWith('*')
  const weekdayRestricted = !texts[4]!.startsWith('*')
  const onDay = day!.has(at.getUTCDate())
  const onWeekday = weekday!.has(at.getUTCDay())
  return minute!.has(at.getUTCMinutes()) && hour!.has(at.getUTCHours()) && month!.has(at.getUTCMonth() + 1)
    && (dayRestricted && weekdayRestricted ? onDay || onWeekday : onDay && onWeekday)
}

export interface Trigger {
  event: 'push' | 'pull_request' | 'release' | 'workflow_dispatch' | 'schedule'
  /** push: refs/heads/x or refs/tags/x; pull_request: the base branch's refs/heads/x. */
  ref: string
  /** pull_request: opened, synchronize, reopened, ready_for_review, closed; release: released or prereleased. */
  action?: string
  /** The files the change touches; undefined: unknown (a new branch), so path filters let it through. */
  paths?: string[]
  /** schedule: the minute it's for. */
  at?: Date
}

/** Whether this workflow runs for an event, by GitHub's rules for its filters. */
export function runsOn(workflow: Workflow, t: Trigger) {
  if (!(t.event in workflow.on))
    return false
  const filters = workflow.on[t.event] ?? {}
  if (t.event === 'workflow_dispatch')
    return true
  if (t.event === 'schedule')
    return !!t.at && schedules(workflow).some(cron => cronMatches(cron, t.at!))
  // GitHub sends each of these as a release goes out; a workflow that asks for several still runs once.
  if (t.event === 'release')
    return list(filters.types)?.some(type => ['published', 'created', t.action].includes(type)) ?? true
  if (t.event === 'pull_request') {
    const types = list(filters.types) ?? ['opened', 'synchronize', 'reopened']
    if (!types.includes(t.action ?? 'opened') || !passes(filters, 'branches', t.ref.replace(/^refs\/heads\//, '')))
      return false
  }
  else {
    const tag = t.ref.startsWith('refs/tags/')
    const name = t.ref.replace(/^refs\/(?:heads|tags)\//, '')
    const hasBranch = filters.branches != null || filters['branches-ignore'] != null
    const hasTag = filters.tags != null || filters['tags-ignore'] != null
    // Only branch filters: tags don't run it, and the other way round; neither: both do.
    if (tag ? (hasBranch && !hasTag) || !passes(filters, 'tags', name) : (hasTag && !hasBranch) || !passes(filters, 'branches', name))
      return false
  }
  if (t.paths && (filters.paths != null || filters['paths-ignore'] != null))
    return t.paths.some(p => passes(filters, 'paths', p))
  return true
}

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)

/** A strategy.matrix as its combinations, with GitHub's include and exclude rules. One empty one without a matrix. */
export function matrixCombinations(matrix: unknown): Record<string, unknown>[] {
  if (!matrix || typeof matrix !== 'object')
    return [{}]
  const { include, exclude, ...axes } = matrix as Record<string, unknown>
  let combos: Record<string, unknown>[] = Object.keys(axes).length
    ? Object.entries(axes).reduce<Record<string, unknown>[]>((acc, [key, values]) => acc.flatMap(c => (Array.isArray(values) ? values : [values]).map(v => ({ ...c, [key]: v }))), [{}])
    : []
  combos = combos.filter(c => !(Array.isArray(exclude) ? exclude as Record<string, unknown>[] : []).some(e => Object.entries(e).every(([k, v]) => same(c[k], v))))
  // An include adds its keys to each combination whose own values it agrees with, else is a combination of its own.
  const original = combos.map(c => ({ ...c }))
  for (const inc of (Array.isArray(include) ? include : []) as Record<string, unknown>[]) {
    let added = false
    original.forEach((orig, i) => {
      if (Object.entries(inc).every(([k, v]) => !(k in axes) || same(orig[k], v))) {
        combos[i] = { ...combos[i], ...inc }
        added = true
      }
    })
    if (!added)
      combos.push({ ...inc })
  }
  return combos.length ? combos : [{}]
}

/** `${{ matrix.x }}` in a job's name or runs-on, the one kind of expression the server needs to read. */
const withMatrix = (text: string, combo: Record<string, unknown>) => text.replace(/\$\{\{\s*matrix\.([\w-]+)\s*\}\}/g, (all, key) => key in combo ? String(combo[key]) : all)

export interface PlannedJob {
  key: string
  name: string
  needs: string[]
  runsOn: string[]
  /** As written, and the matrix's values it may ask for: concurrencyOf. */
  concurrency: unknown
  matrix: Record<string, unknown>
  condition: string
  /** The workflow with only this job, its matrix this one combination: what the runner gets. */
  payload: string
}

/** A workflow's jobs, a matrix job once per combination; `needs` naming no job are dropped. */
export function planJobs(workflow: Workflow): PlannedJob[] {
  const { jobs, ...rest } = workflow.raw
  return Object.entries(jobs as Record<string, any>).flatMap(([key, job]) => {
    if (!job || typeof job !== 'object')
      return []
    const combos = matrixCombinations(job.strategy?.matrix)
    return combos.map(combo => {
      const keyed = Object.keys(combo).length > 0
      const base = String(job.name ?? key)
      const name = keyed && !/\$\{\{\s*matrix\./.test(base) ? `${base} (${Object.values(combo).map(v => typeof v === 'object' ? JSON.stringify(v) : String(v)).join(', ')})` : withMatrix(base, combo)
      const runsOnRaw = job['runs-on']
      const runsOn = (list(runsOnRaw && typeof runsOnRaw === 'object' && !Array.isArray(runsOnRaw) ? runsOnRaw.labels : runsOnRaw) ?? []).map(l => withMatrix(l, combo))
      const single = keyed ? { ...job, strategy: { ...job.strategy, matrix: Object.fromEntries(Object.entries(combo).map(([k, v]) => [k, [v]])) } } : job
      return {
        key,
        name,
        needs: (list(job.needs) ?? []).filter(n => Object.hasOwn(jobs, n)),
        runsOn,
        concurrency: job.concurrency,
        matrix: combo,
        condition: typeof job.if === 'string' ? job.if : job.if === undefined ? '' : String(job.if),
        payload: stringify({ ...rest, jobs: { [key]: single } }),
      }
    })
  })
}

type Contexts = Record<string, unknown>

/** A `concurrency:`, a run's or a job's: its group ('' for none) and whether a new one stops the one going. */
export function concurrencyOf(value: unknown, contexts: Contexts) {
  const { group, 'cancel-in-progress': cancels } = value && typeof value === 'object' ? value as Record<string, unknown> : { group: value }
  return {
    group: ['string', 'number'].includes(typeof group) ? fill(String(group), contexts).trim().slice(0, 400) : '',
    cancels: isTrue(cancels, contexts),
  }
}

/** What a workflow says of the run itself: its title (run-name) and its concurrency group. */
export function runSettings(workflow: Workflow, contexts: Contexts) {
  const { 'run-name': name, concurrency } = workflow.raw
  return { title: typeof name === 'string' ? fill(name, contexts).trim().slice(0, 250) : '', ...concurrencyOf(concurrency, contexts) }
}

/** Step names for a job's log, from its workflow (the runner reports results by index). */
export function stepNames(payload: string): string[] {
  const job = Object.values((parse(payload) as { jobs: Record<string, any> }).jobs)[0]
  return ((job?.steps ?? []) as Record<string, any>[]).map((s, i) => String(s.name ?? (s.uses ? `Run ${s.uses}` : s.run ? `Run ${String(s.run).split('\n')[0]}` : `Step ${i + 1}`)))
}

/** After its needs: run it (all succeeded, or its `if` asks for always/failure/cancelled), or skip it. */
export function afterNeeds(condition: string, results: string[]) {
  if (results.every(r => r === 'success'))
    return 'waiting'
  return /\b(?:always|failure|cancelled)\(\)/.test(condition) ? 'waiting' : 'skipped'
}

/** How long a waiting job is left to an idle runner of higher priority (runner priority, GitLab #14976). */
export const HEAD_START_MS = 30_000

/**
 * The job a runner should take: the oldest whose runs-on its labels cover, except one that an idle runner of higher
 * priority could take too, while it's younger than the head start (after that, anyone's, so nothing starves).
 * `ahead`: the labels of each idle, online runner ranked above this one.
 */
export function pickJob<J extends { runsOn: string, waitingSince: string | null }>(jobs: J[], labels: Set<string>, ahead: Set<string>[], now = Date.now()) {
  const fits = (have: Set<string>, j: J) => (JSON.parse(j.runsOn) as string[]).every(l => have.has(l))
  const fresh = (j: J) => !!j.waitingSince && now - Date.parse(j.waitingSince) < HEAD_START_MS
  return jobs.find(j => fits(labels, j) && !(fresh(j) && ahead.some(a => fits(a, j))))
}
