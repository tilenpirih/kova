import type { PushedRef } from './pulls'
import type { RepoRow } from './repo'
import type { Trigger, Workflow } from './workflows'
import { Buffer } from 'node:buffer'
import { randomBytes } from 'node:crypto'
import { join } from 'node:path'
import { RESULT, RESULT_NAME } from './runnerProtocol'

// CI: GitHub Actions workflows run by act_runner or Forgejo's runner (server/api/actions: their protocol). An event
// (push, a pull request opened or pushed to, "Run workflow") starts a run per workflow whose triggers match, a run
// holds its jobs (server/utils/workflows.ts plans them), a runner with the labels a job runs on takes it, reports its
// steps and log, and its result goes on the commit as a status (so pull requests and required checks see it).

export type JobStatus = 'blocked' | 'waiting' | 'running' | 'success' | 'failure' | 'cancelled' | 'skipped'
export const DONE: JobStatus[] = ['success', 'failure', 'cancelled', 'skipped']

export interface RunRow {
  id: number
  repoId: number
  number: number
  workflow: string
  name: string
  event: string
  ref: string
  sha: string
  title: string
  actorId: number | null
  issueId: number | null
  payload: string
  status: JobStatus
  createdAt: string
  startedAt: string | null
  stoppedAt: string | null
  /** From a fork: no secrets, and a token that only reads. */
  untrusted: number
  /** Waits for someone who can write here to let it run; its jobs are blocked until then. */
  held: number
  /** The group its workflow's `concurrency` puts it in, one at a time; `cancels`: it stops the others of it. */
  concurrency: string | null
  cancels: number
  /** Waits for the one of its group that's going; its jobs are blocked until then. */
  queued: number
  /** The number of the newer run of its group that took its place. */
  replacedBy: number | null
}
export const RUN_COLUMNS = `
  id, repo_id AS repoId, number, workflow, name, event, ref, sha, title, actor_id AS actorId, issue_id AS issueId,
  payload, status, created_at AS createdAt, started_at AS startedAt, stopped_at AS stoppedAt, untrusted, held, concurrency, cancels, queued, replaced_by AS replacedBy`

export interface JobRow {
  id: number
  runId: number
  key: string
  name: string
  needs: string
  runsOn: string
  condition: string
  payload: string
  status: JobStatus
  runnerId: number | null
  steps: string
  outputs: string
  logLines: number
  startedAt: string | null
  stoppedAt: string | null
  /** Its own concurrency group, as a run's. */
  concurrency: string | null
  cancels: number
  queued: number
  replacedBy: number | null
}
export const JOB_COLUMNS = `
  id, run_id AS runId, key, name, needs, runs_on AS runsOn, condition, payload, status, runner_id AS runnerId,
  steps, outputs, log_lines AS logLines, started_at AS startedAt, stopped_at AS stoppedAt, concurrency, cancels, queued, replaced_by AS replacedBy`

export interface RunnerRow { id: number, uuid: string, name: string, labels: string, version: string }

export const runById = (id: number) => one<RunRow>(`SELECT ${RUN_COLUMNS} FROM action_runs WHERE id = ?`, id)

/** Where a job's log is kept: with the repo's uploads, so deleting the repo takes it along. */
export const jobLogFile = (repoId: number, jobId: number) => join(useRuntimeConfig().dataDir, 'uploads', 'repos', String(repoId), 'actions', `${jobId}.log`)

// The Actions page, "Run workflow" and every push read them; a commit's never change.
const workflows = memo<{ path: string, workflow: ReturnType<typeof parseWorkflow> }[]>(64)
const MAX_WORKFLOWS = 1024 * 1024

/** The workflows at a commit (a full SHA): the ones in the first of WORKFLOW_DIRS that has any (Gitea's rule). */
export function workflowFiles(dir: string, sha: string) {
  return workflows(`${dir}\0${sha}`, async () => {
    // Folders that aren't there are left out, no error: one git for all three.
    const entries = (await git(dir, ['ls-tree', '-z', '-l', sha, '--', ...WORKFLOW_DIRS.map(folder => `${folder}/`)])).split('\0').flatMap(line => {
      const [meta = '', path = ''] = line.split('\t')
      const [, type, id = '', size] = meta.split(/ +/)
      return type === 'blob' && /\.ya?ml$/i.test(path) ? [{ path, id, size: Number(size) }] : []
    })
    const folder = WORKFLOW_DIRS.find(f => entries.some(e => e.path.startsWith(`${f}/`)))
    let room = MAX_WORKFLOWS
    const files = entries.filter(e => e.path.startsWith(`${folder}/`)).slice(0, 200).map(e => {
      const read = e.size <= room
      room -= read ? e.size : 0
      return { ...e, read }
    })
    // "<sha> blob <size>", the file and a newline, for each.
    const wanted = files.filter(f => f.read)
    const out = wanted.length ? await gitRaw(dir, ['cat-file', '--batch'], { input: `${wanted.map(f => f.id).join('\n')}\n` }) : undefined
    let at = 0
    return files.map(({ path, size, read }) => {
      if (!out || !read)
        return { path, workflow: parseWorkflow(null, path) }
      const start = out.indexOf('\n', at) + 1
      at = start + size + 1
      return { path, workflow: parseWorkflow(out.toString('utf8', start, start + size), path) }
    })
  })
}

/**
 * Reads the `schedule:` crons in a repo's default branch head into action_schedules: whenever that branch moves
 * (refMoved), after an import or adoption, and for every repo as the server starts (plugins/actions.ts), so the
 * scheduler's minute reads that table only.
 * ponytail: two moves of one branch at once may finish out of order and keep the older crons until its next move.
 */
export async function refreshSchedules(repoId: number, dir: string) {
  const refs = await listRefs(dir)
  const branch = await defaultBranch(dir, refs)
  const sha = refs.find(r => r.kind === 'branch' && r.name === branch)?.commit
  const crons = sha
    ? (await workflowFiles(dir, sha)).flatMap(({ path, workflow }) => 'error' in workflow ? [] : schedules(workflow).map(cron => ({ workflow: path, cron })))
    : []
  transaction(() => {
    run('DELETE FROM action_schedules WHERE repo_id = ?', repoId)
    for (const c of crons)
      run('INSERT OR IGNORE INTO action_schedules (repo_id, workflow, cron, branch, sha) VALUES (?, ?, ?, ?, ?)', repoId, c.workflow, c.cron, branch, sha!)
  })
}

/** refreshSchedules for every repo, at start-up: what moved while this version wasn't running. Never throws. */
export async function refreshAllSchedules() {
  const root = useRuntimeConfig().dataDir
  for (const repo of all<{ id: number, owner: string, name: string }>('SELECT r.id, o.name AS owner, r.name FROM repos r JOIN users o ON o.id = r.owner_id')) {
    const dir = repoDir(root, repo.owner, repo.name)
    if (dir)
      await refreshSchedules(repo.id, dir).catch(error => console.warn(`[actions] schedules, ${repo.owner}/${repo.name}: ${(error as Error).message}`))
  }
}

/**
 * Starts the scheduled workflows due this minute: `schedule:` in the default branch's head, as on GitHub (archived
 * repos and mirrors don't run them). Called once a minute by one worker (plugins/actions.ts).
 */
export async function scheduledRuns(at: Date) {
  if (!one('SELECT 1 FROM action_runners LIMIT 1'))
    return
  const root = useRuntimeConfig().dataDir
  const due = all<{ repoId: number, workflow: string, cron: string, branch: string, sha: string }>(
    `SELECT s.repo_id AS repoId, s.workflow, s.cron, s.branch, s.sha FROM action_schedules s JOIN repos r ON r.id = s.repo_id
     WHERE r.archived_at IS NULL AND r.mirror_url IS NULL ORDER BY s.repo_id, s.workflow`,
  ).filter(s => cronMatches(s.cron, at))
  // A workflow runs once in a minute, however many of its crons fall on it.
  const started = new Set<string>()
  for (const s of due) {
    if (started.has(`${s.repoId}\0${s.workflow}`))
      continue
    started.add(`${s.repoId}\0${s.workflow}`)
    const repo = repoById(s.repoId)!
    try {
      await startRuns(repo, repoDir(root, repo.owner, repo.name)!, {
        event: 'schedule',
        ref: `refs/heads/${s.branch}`,
        filterRef: `refs/heads/${s.branch}`,
        sha: s.sha,
        at,
        payload: await fullPayload(repo, { schedule: s.cron }, null),
        actorId: null,
        title: t('Scheduled ({cron})', { cron: s.cron }),
        workflow: s.workflow,
      })
    }
    catch (error) {
      console.warn(`[actions] schedule, ${repo.owner}/${repo.name}: ${(error as Error).message}`)
    }
  }
}

export interface RunEvent {
  event: Trigger['event']
  /** github.ref: refs/heads/x, refs/tags/x, refs/pull/7/head. */
  ref: string
  /** What branch filters look at: the branch pushed, or a pull request's base. */
  filterRef: string
  sha: string
  action?: string
  paths?: string[]
  /** github.event: the webhook's payload for it. */
  payload: object
  actorId: number | null
  issueId?: number
  title: string
  /** "Run workflow" (and a re-run): this file only. */
  workflow?: string
  /** schedule: the minute it's for. */
  at?: Date
  /** A run again: its triggers let it through once, they aren't asked again. */
  again?: boolean
  /** From a fork (RunRow), and whether it waits to be let run. */
  untrusted?: boolean
  held?: boolean
}

/**
 * Starts a run for each workflow at the event's commit whose triggers match. Nothing while no runner has registered:
 * an imported repo's .github/workflows would otherwise wait forever as pending checks. Never throws.
 */
export async function startRuns(repo: RepoRow, dir: string, e: RunEvent) {
  if (!one('SELECT 1 FROM action_runners LIMIT 1'))
    return []
  const started: number[] = []
  const warn = (error: unknown) => console.warn(`[actions] ${repo.owner}/${repo.name}: ${(error as Error).message}`)
  const files = await workflowFiles(dir, e.sha).catch(error => {
    warn(error)
    return []
  })
  for (const file of files) {
    if (e.workflow && file.path !== e.workflow)
      continue
    // Each on its own: one the server can't make sense of doesn't stop the others.
    try {
      const { workflow } = file
      if ('error' in workflow || !(e.again || runsOn(workflow, { event: e.event, ref: e.filterRef, action: e.action, paths: e.paths, at: e.at })))
        continue
      const id = createRun(repo, file.path, workflow, e)
      if (id)
        started.push(id)
    }
    catch (error) {
      warn(error)
    }
  }
  return started
}

function createRun(repo: RepoRow, file: string, workflow: Workflow, e: RunEvent) {
  const jobs = planJobs(workflow)
  if (!jobs.length)
    return
  const { runId, stopped, touched } = transaction(() => {
    const number = one<{ n: number }>('SELECT coalesce(max(number), 0) + 1 AS n FROM action_runs WHERE repo_id = ?', repo.id)!.n
    const runId = insert(
      'INSERT INTO action_runs (repo_id, number, workflow, name, event, ref, sha, title, actor_id, issue_id, payload, untrusted, held) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
      repo.id,
      number,
      file,
      workflow.name,
      e.event,
      e.ref,
      e.sha,
      e.title,
      e.actorId,
      e.issueId ?? null,
      JSON.stringify(e.payload),
      Number(!!e.untrusted),
      Number(!!e.held),
    )
    const github = githubContext(runById(runId)!, repo)
    const contexts = { github, inputs: github.event.inputs ?? {}, vars: e.untrusted ? {} : jobSecrets(repo.id, false) }
    // What the server can't work out is left as if it wasn't there.
    const known = <T>(read: () => T): Partial<T> => {
      try {
        return read()
      }
      catch (error) {
        console.warn(`[actions] ${repo.owner}/${repo.name}, ${file}: ${(error as Error).message}`)
        return {}
      }
    }
    // A fork's workflow names its groups as it likes: they're its pull request's own, not the ones deploys wait in.
    const own = (group = '') => group && e.untrusted ? `${group} (${e.ref})` : group || null
    for (const j of jobs) {
      const { group, cancels } = known(() => concurrencyOf(j.concurrency, { ...contexts, matrix: j.matrix }))
      insert(
        'INSERT INTO action_jobs (run_id, key, name, needs, runs_on, condition, payload, status, concurrency, cancels) VALUES (?, ?, ?, ?, ?, ?, ?, \'blocked\', ?, ?)',
        runId,
        j.key,
        j.name,
        JSON.stringify(j.needs),
        JSON.stringify(j.runsOn),
        j.condition,
        j.payload,
        own(group),
        Number(!!cancels),
      )
    }
    const { title, group, cancels } = known(() => runSettings(workflow, contexts))
    run('UPDATE action_runs SET title = ?, concurrency = ?, cancels = ? WHERE id = ?', title || e.title, own(group), Number(!!cancels), runId)
    return { runId, stopped: e.held ? [] : enterGroup(runId), touched: startJobs(runId) }
  })
  stopped.forEach(cancelRun)
  new Set(touched).forEach(settle)
  publishStatuses(runId)
  return runId
}

/** The other runs of a run's group that aren't done or held, the newest first. */
function groupOf(wfRun: RunRow) {
  return all<{ id: number, queued: number }>(
    'SELECT id, queued FROM action_runs WHERE repo_id = ? AND concurrency = ? AND id <> ? AND stopped_at IS NULL AND held = 0 ORDER BY id DESC',
    wfRun.repoId,
    wfRun.concurrency,
    wfRun.id,
  )
}

/**
 * GitHub's `concurrency`: one run of a group goes at a time, and one more waits for it. A newer one takes the waiting
 * one's place and, with cancel-in-progress, the going one's too: those it replaces, for the caller to cancel after the
 * transaction this is part of. ponytail: a run's groups and its jobs' (startJob) are apart; GitHub has them as one.
 */
function enterGroup(runId: number) {
  const wfRun = runById(runId)!
  if (!wfRun.concurrency)
    return []
  const others = groupOf(wfRun)
  const replaced = wfRun.cancels ? others : others.filter(o => o.queued)
  if (replaced.length < others.length)
    run('UPDATE action_runs SET queued = 1 WHERE id = ?', runId)
  for (const { id } of replaced)
    run('UPDATE action_runs SET replaced_by = ? WHERE id = ?', wfRun.number, id)
  return replaced.map(o => o.id)
}

/** A run is done: the one of its group that waited goes. */
function leaveGroup(wfRun: RunRow) {
  const next = transaction(() => {
    const others = wfRun.concurrency ? groupOf(wfRun) : []
    if (!others.length || others.some(o => !o.queued))
      return
    run('UPDATE action_runs SET queued = 0 WHERE id = ?', others[0]!.id)
    return { id: others[0]!.id, touched: startJobs(others[0]!.id) }
  })
  if (next) {
    new Set(next.touched).forEach(settle)
    publishStatuses(next.id)
  }
}

/**
 * The jobs of a run that need no other one start, unless the run itself waits. The runs whose jobs they replaced, for
 * the caller to settle after the transaction this is part of.
 */
function startJobs(runId: number) {
  const wfRun = runById(runId)!
  if (wfRun.held || wfRun.queued)
    return []
  return all<JobRow>(`SELECT ${JOB_COLUMNS} FROM action_jobs WHERE run_id = ? AND status = 'blocked' AND needs = '[]' ORDER BY id`, runId).flatMap(job => startJob(wfRun, job))
}

/** A repo's jobs of a concurrency group that go (or wait for a runner) or are queued, the newest first. */
function jobGroup(repoId: number, group: string) {
  return all<{ id: number, runId: number, queued: number }>(
    `SELECT j.id, j.run_id AS runId, j.queued FROM action_jobs j JOIN action_runs r ON r.id = j.run_id
     WHERE j.concurrency = ? AND r.repo_id = ? AND j.stopped_at IS NULL AND (j.queued = 1 OR j.status <> 'blocked') ORDER BY j.id DESC`,
    group,
    repoId,
  )
}

/** A job's turn: it waits for a runner now, or for the one of its concurrency group that goes (as enterGroup, startJobs). */
function startJob(wfRun: RunRow, job: JobRow) {
  const others = job.concurrency ? jobGroup(wfRun.repoId, job.concurrency) : []
  const replaced = job.cancels ? others : others.filter(o => o.queued)
  const waits = replaced.length < others.length
  run('UPDATE action_jobs SET status = ?, queued = ?, updated_at = ? WHERE id = ?', waits ? 'blocked' : 'waiting', Number(waits), now(), job.id)
  for (const { id } of replaced)
    run(`UPDATE action_jobs SET status = 'cancelled', queued = 0, stopped_at = ?, replaced_by = ? WHERE id = ?`, now(), wfRun.number, id)
  return replaced.map(o => o.runId)
}

const CHECK_STATE: Record<JobStatus, 'pending' | 'success' | 'failure' | 'error'> = { blocked: 'pending', waiting: 'pending', running: 'pending', success: 'success', skipped: 'success', failure: 'failure', cancelled: 'error' }
const DESCRIPTION: Record<JobStatus, string> = { blocked: 'Waiting for the jobs it needs', waiting: 'Waiting for a runner', running: 'Running', success: 'Successful', skipped: 'Skipped', failure: 'Failed', cancelled: 'Cancelled' } // i18n: commit statuses, which tools read through the API as GitHub's

const HELD = 'Waiting for approval to run' // i18n: a commit status too
const QUEUED = 'Waiting for another run of its concurrency group' // i18n: and so is this

/** Each job of a run as a status on its commit: "<workflow> / <job> (<event>)", linking to the job. */
function publishStatuses(runId: number) {
  const wfRun = runById(runId)!
  const repo = repoById(wfRun.repoId)
  if (!repo)
    return
  for (const job of all<JobRow>(`SELECT ${JOB_COLUMNS} FROM action_jobs WHERE run_id = ?`, runId)) {
    const took = job.startedAt && job.stoppedAt ? ` in ${runDuration((Date.parse(job.stoppedAt) - Date.parse(job.startedAt)) / 1000)}` : ''
    setCommitStatus(repo.id, wfRun.sha, {
      context: `${wfRun.name} / ${job.name} (${wfRun.event})`,
      state: CHECK_STATE[job.status],
      description: wfRun.held ? HELD : (wfRun.queued || job.queued) && job.status === 'blocked' ? QUEUED : `${DESCRIPTION[job.status]}${job.status === 'success' || job.status === 'failure' ? took : ''}`,
      targetUrl: `${siteUrl()}/${repo.owner}/${repo.name}/actions/runs/${wfRun.number}?job=${job.id}`,
    })
  }
}

/**
 * After a job changed: blocked jobs whose needs are all done start or are skipped (skips cascade), one that waited for
 * a job of its concurrency group goes, and the run's status follows its jobs. Then the statuses on the commit.
 */
function settle(runId: number) {
  const { finished, touched } = transaction(() => {
    const wfRun = runById(runId)!
    const touched: number[] = []
    const jobs = () => all<JobRow>(`SELECT ${JOB_COLUMNS} FROM action_jobs WHERE run_id = ? ORDER BY id`, runId)
    for (let changed = true; changed;) {
      changed = false
      const list = jobs()
      for (const job of list.filter(j => j.status === 'blocked' && !j.queued)) {
        const needed = list.filter(j => (JSON.parse(job.needs) as string[]).includes(j.key))
        if (needed.some(j => !DONE.includes(j.status)))
          continue
        if (afterNeeds(job.condition, needed.map(j => j.status)) === 'waiting')
          touched.push(...startJob(wfRun, job))
        else
          run(`UPDATE action_jobs SET status = 'skipped', stopped_at = ?, updated_at = ? WHERE id = ?`, now(), now(), job.id)
        changed = true
      }
    }
    for (const group of new Set(jobs().filter(j => j.concurrency && DONE.includes(j.status)).map(j => j.concurrency!.toLowerCase()))) {
      const [next, ...others] = jobGroup(wfRun.repoId, group)
      if (!next?.queued || others.some(o => !o.queued))
        continue
      run(`UPDATE action_jobs SET status = 'waiting', queued = 0, updated_at = ? WHERE id = ?`, now(), next.id)
      touched.push(next.runId)
    }
    const statuses = jobs().map(j => j.status)
    const done = statuses.every(s => DONE.includes(s))
    const status: JobStatus = !done
      ? (statuses.some(s => s === 'running' || DONE.includes(s)) ? 'running' : 'waiting')
      : statuses.includes('failure') ? 'failure' : statuses.includes('cancelled') ? 'cancelled' : statuses.every(s => s === 'skipped') ? 'skipped' : 'success'
    run('UPDATE action_runs SET status = ?, stopped_at = CASE WHEN ? THEN coalesce(stopped_at, ?) END WHERE id = ?', status, Number(done), now(), runId)
    return { finished: done && !DONE.includes(wfRun.status), touched: new Set(touched.filter(id => id !== runId)) }
  })
  touched.forEach(settle)
  publishStatuses(runId)
  const wfRun = finished ? runById(runId) : undefined
  const repo = wfRun && repoById(wfRun.repoId)
  if (wfRun)
    leaveGroup(wfRun)
  if (repo)
    runFinishedEvent(repo, wfRun)
}

/** What a runner's labels are called: `ubuntu-latest:docker://node:26` is ubuntu-latest. */
const labelsOf = (json: string) => new Set((JSON.parse(json) as string[]).map(l => l.split(':')[0]!))
/** Since when a runner has to have asked for work to be there: they do every few seconds. */
const lately = () => new Date(Date.now() - 90_000).toISOString().replace(/\.\d+Z$/, 'Z')

/** Why a job still waits: no runner has its labels, those that do are away, or they're busy. */
export function waitsForRunner(runsOn: string[]): 'none' | 'offline' | 'busy' {
  const able = all<{ labels: string, seenAt: string | null }>('SELECT labels, seen_at AS seenAt FROM action_runners').filter(r => runsOn.every(l => labelsOf(r.labels).has(l)))
  return !able.length ? 'none' : able.some(r => r.seenAt && r.seenAt > lately()) ? 'busy' : 'offline'
}

/** A waiting job for this runner (its labels cover the job's runs-on), now running with a token of its own. */
export function claimJob(runner: RunnerRow) {
  const picked = transaction(() => {
    // Idle runners online (seen in the last minute and a half) ranked above this one: their head start.
    const ahead = all<{ labels: string }>(
      `SELECT labels FROM action_runners a WHERE a.priority > (SELECT priority FROM action_runners WHERE id = ?) AND a.seen_at > ?
         AND NOT EXISTS (SELECT 1 FROM action_jobs j WHERE j.runner_id = a.id AND j.status = 'running')`,
      runner.id,
      lately(),
    ).map(a => labelsOf(a.labels))
    // Only those its labels cover, or a hundred waiting for a label nobody has would keep all others from every runner.
    const mine = labelsOf(runner.labels)
    const next = pickJob(all<{ id: number, runsOn: string, waitingSince: string | null }>(
      `SELECT id, runs_on AS runsOn, coalesce(updated_at, (SELECT created_at FROM action_runs r WHERE r.id = run_id)) AS waitingSince
       FROM action_jobs WHERE status = 'waiting' AND NOT EXISTS (SELECT 1 FROM json_each(runs_on) WHERE value NOT IN (SELECT value FROM json_each(?)))
       ORDER BY id LIMIT 100`,
      JSON.stringify([...mine]),
    ), mine, ahead)
    if (!next)
      return
    const job = one<JobRow>(`SELECT ${JOB_COLUMNS} FROM action_jobs WHERE id = ?`, next.id)!
    const token = randomBytes(20).toString('hex')
    run(`UPDATE action_jobs SET status = 'running', runner_id = ?, token_hash = ?, started_at = ?, updated_at = ? WHERE id = ?`, runner.id, hashToken(token), now(), now(), job.id)
    run(`UPDATE action_runs SET status = 'running', started_at = coalesce(started_at, ?) WHERE id = ?`, now(), job.runId)
    return { job, token }
  })
  if (!picked)
    return
  publishStatuses(picked.job.runId)
  return taskFor(picked.job, picked.token)
}

/** GitHub's `github` context for a run, but for what only a job has. */
function githubContext(wfRun: RunRow, repo: RepoRow) {
  const site = siteUrl()
  const payload = JSON.parse(wfRun.payload)
  const pull = wfRun.event === 'pull_request' ? payload.pull_request : undefined
  const actor = wfRun.actorId ? one<{ name: string }>('SELECT name FROM users WHERE id = ?', wfRun.actorId)?.name : undefined
  return {
    event: payload,
    event_name: wfRun.event,
    ref: wfRun.ref,
    ref_name: wfRun.ref.replace(/^refs\/(?:heads|tags)\//, '').replace(/^refs\/pull\/(\d+)\/head$/, '$1/merge'),
    ref_type: wfRun.ref.startsWith('refs/tags/') ? 'tag' : 'branch',
    sha: wfRun.sha,
    head_ref: pull?.head?.ref ?? '',
    base_ref: pull?.base?.ref ?? '',
    repository: `${repo.owner}/${repo.name}`,
    repository_owner: repo.owner,
    actor: actor ?? 'ghost',
    run_id: String(wfRun.id),
    run_number: String(wfRun.number),
    run_attempt: '1',
    retention_days: '90',
    workflow: wfRun.name,
    server_url: site,
    api_url: `${site}/api`,
  }
}

/** What a runner needs for a job: its workflow, the github context, secrets, variables, and the jobs it needs. */
function taskFor(job: JobRow, token: string) {
  const wfRun = runById(job.runId)!
  const repo = repoById(wfRun.repoId)!
  const siblings = all<JobRow>(`SELECT ${JOB_COLUMNS} FROM action_jobs WHERE run_id = ?`, wfRun.id)
  // A matrix job's results together: success only if every combination succeeded, outputs merged.
  const needs = Object.fromEntries((JSON.parse(job.needs) as string[]).map(key => {
    const done = siblings.filter(j => j.key === key)
    const result = done.every(j => j.status === 'success') ? 'success' : done.find(j => j.status !== 'success')!.status
    return [key, { outputs: Object.assign({}, ...done.map(j => JSON.parse(j.outputs))), result: RESULT[result as keyof typeof RESULT] ?? RESULT.failure }]
  }))
  return {
    id: job.id,
    workflowPayload: Buffer.from(job.payload),
    context: {
      ...githubContext(wfRun, repo),
      job: job.key,
      token,
      // ACTIONS_RUNTIME_TOKEN, for artifacts (artifacts.ts).
      gitea_runtime_token: runtimeToken(job.id, wfRun.id, hashToken(token)),
      // Actions in `uses:` without a host come from GitHub, as people's workflows expect.
      gitea_default_actions_url: 'https://github.com',
      forgejo_default_actions_url: 'https://github.com',
    },
    secrets: { ...(wfRun.untrusted ? {} : jobSecrets(repo.id, true)), GITHUB_TOKEN: token, GITEA_TOKEN: token, FORGEJO_TOKEN: token },
    needs,
    vars: wfRun.untrusted ? {} : jobSecrets(repo.id, false),
  }
}

interface StepIn { id?: number, result?: number, startedAt?: string, stoppedAt?: string, logIndex?: number, logLength?: number, name?: string }

/**
 * A runner's report on a job: its steps, outputs, and once it has one, its result. A job cancelled here stays
 * cancelled, and the answer says so, which stops the runner.
 */
export function updateJob(runner: RunnerRow, state: { id?: number, result?: number, startedAt?: string, stoppedAt?: string, steps: StepIn[], reportedSteps: StepIn[] }, outputs: Record<string, string>) {
  const { answer, finished } = transaction(() => reportJob(runner, state, outputs)) ?? {}
  if (finished)
    settle(finished)
  return answer
}

/** updateJob's part in the database, at once: someone may cancel the job at the same moment. */
function reportJob(runner: RunnerRow, state: Parameters<typeof updateJob>[1], outputs: Record<string, string>) {
  const job = one<JobRow>(`SELECT ${JOB_COLUMNS} FROM action_jobs WHERE id = ? AND runner_id = ?`, state.id ?? 0, runner.id)
  if (!job)
    return
  const names = stepNames(job.payload)
  const reported = state.reportedSteps.length ? state.reportedSteps : state.steps
  const steps = reported.map((s, i) => ({
    name: s.name || names[s.id ?? i] || `Step ${i + 1}`,
    result: RESULT_NAME[s.result ?? 0] || null,
    startedAt: s.startedAt ?? null,
    stoppedAt: s.stoppedAt ?? null,
    logIndex: s.logIndex ?? 0,
    logLength: s.logLength ?? 0,
  }))
  const merged = { ...JSON.parse(job.outputs), ...outputs }
  const result = RESULT_NAME[state.result ?? 0]
  const finished = job.status === 'running' && !!result
  run(
    'UPDATE action_jobs SET steps = ?, outputs = ?, updated_at = ?, status = ?, stopped_at = coalesce(stopped_at, ?) WHERE id = ?',
    JSON.stringify(steps),
    JSON.stringify(merged),
    now(),
    finished ? result : job.status,
    finished || job.status === 'cancelled' ? (state.stoppedAt ?? now()) : null,
    job.id,
  )
  return {
    finished: finished ? job.runId : undefined,
    answer: { state: { id: job.id, result: job.status === 'cancelled' ? RESULT.cancelled : (state.result ?? 0) }, sentOutputs: Object.keys(merged) },
  }
}

/** Log lines from a runner, from line `index` on; lines it sends again are skipped. The count now kept. */
export async function appendLog(runner: RunnerRow, taskId: number, index: number, rows: { time?: string, content?: string }[]) {
  const job = one<{ id: number, runId: number, logLines: number }>('SELECT id, run_id AS runId, log_lines AS logLines FROM action_jobs WHERE id = ? AND runner_id = ?', taskId, runner.id)
  if (!job)
    return
  const fresh = index <= job.logLines ? rows.slice(job.logLines - index) : []
  if (fresh.length) {
    await writeLog(jobLogFile(runById(job.runId)!.repoId, job.id), fresh)
    run('UPDATE action_jobs SET log_lines = log_lines + ?, updated_at = ? WHERE id = ?', fresh.length, now(), job.id)
  }
  return job.logLines + fresh.length
}

/** Lets a held run go: its jobs that need no other wait for a runner. Whether it was held. */
export function approveRun(runId: number) {
  const going = transaction(() => {
    if (!run('UPDATE action_runs SET held = 0 WHERE id = ? AND held = 1', runId).changes)
      return
    return { stopped: enterGroup(runId), touched: startJobs(runId) }
  })
  if (!going)
    return false
  going.stopped.forEach(cancelRun)
  new Set(going.touched).forEach(settle)
  publishStatuses(runId)
  return true
}

/** The runs of a pull request (from a fork) that wait to be let run. */
export const heldRuns = (issueId: number) => all<{ id: number, number: number, name: string }>('SELECT id, number, name FROM action_runs WHERE issue_id = ? AND held = 1 ORDER BY id', issueId)

/** Stops a run: jobs not done are cancelled (a running one when its runner next reports). */
export function cancelRun(runId: number) {
  run('UPDATE action_runs SET held = 0, queued = 0 WHERE id = ?', runId)
  run(`UPDATE action_jobs SET status = 'cancelled', queued = 0, stopped_at = ? WHERE run_id = ? AND status IN ('blocked', 'waiting', 'running')`, now(), runId)
  settle(runId)
}

/** Runs a workflow again, from the same commit and event, as a new run. */
export async function rerun(repo: RepoRow, dir: string, old: RunRow, actorId: number) {
  const [id] = await startRuns(repo, dir, {
    event: old.event as RunEvent['event'],
    ref: old.ref,
    filterRef: old.ref,
    again: true,
    sha: old.sha,
    action: JSON.parse(old.payload).action,
    payload: JSON.parse(old.payload),
    actorId,
    issueId: old.issueId ?? undefined,
    title: old.title,
    workflow: old.workflow,
    untrusted: !!old.untrusted,
  })
  return id
}

/** A job's token (GITHUB_TOKEN) while it runs: its repo, for git to let it clone, and push unless it's a fork's. */
export function jobByToken(token: string) {
  return one<{ id: number, repoId: number, untrusted: number }>(
    `SELECT j.id, r.repo_id AS repoId, r.untrusted FROM action_jobs j JOIN action_runs r ON r.id = j.run_id WHERE j.token_hash = ? AND j.status = 'running'`,
    hashToken(token),
  )
}

/** A job whose runner went quiet for ten minutes failed: it went away (stopped, crashed, lost its network). */
export function failLostJobs() {
  const lost = all<{ id: number, runId: number }>(`SELECT id, run_id AS runId FROM action_jobs WHERE status = 'running' AND updated_at < ?`, new Date(Date.now() - 600_000).toISOString().replace(/\.\d+Z$/, 'Z'))
  for (const job of lost) {
    run(`UPDATE action_jobs SET status = 'failure', stopped_at = ? WHERE id = ?`, now(), job.id)
    settle(job.runId)
  }
}

/** The token runners register with (`act_runner register --token …`), made on first use; admins see and renew it. */
export function runnerRegistrationToken(renew = false) {
  const saved = one<{ value: string }>(`SELECT value FROM settings WHERE key = 'runner_token'`)?.value
  if (saved && !renew)
    return saved
  const token = randomBytes(20).toString('hex')
  run(`INSERT INTO settings (key, value) VALUES ('runner_token', ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value`, token)
  return token
}

const firstLine = (message: string) => message.split('\n')[0]!

/** A ref moved: push workflows, and pull_request (synchronize) for the open pull requests from that branch. */
export async function actionsOnRefMoved(dir: string, repo: RepoRow, actorId: number | null, moved: PushedRef, commits: { id: string, message: string, timestamp: string, author: { name: string, email: string } }[]) {
  if (/^0+$/.test(moved.sha) || !one('SELECT 1 FROM action_runners LIMIT 1'))
    return
  // The files it changed, for path filters; a new branch: unknown, so they let it through.
  const paths = /^0+$/.test(moved.old) ? undefined : (await git(dir, ['diff', '--name-only', '-z', moved.old, moved.sha]).catch(() => '')).split('\0').filter(Boolean)
  await startRuns(repo, dir, {
    event: 'push',
    ref: moved.ref,
    filterRef: moved.ref,
    sha: moved.sha,
    paths,
    payload: await fullPayload(repo, pushBody(repo, moved, commits, actorId), actorId),
    actorId,
    title: firstLine(commits[0]?.message ?? moved.ref),
  })
  if (!moved.ref.startsWith('refs/heads/'))
    return
  const pulls = all<{ issueId: number }>(
    `SELECT p.issue_id AS issueId FROM pull_requests p JOIN issues i ON i.id = p.issue_id WHERE i.repo_id = ? AND p.head = ? AND p.head_owner IS NULL AND i.closed_at IS NULL AND p.merged_at IS NULL`,
    repo.id,
    moved.ref.slice(11),
  )
  for (const p of pulls)
    await pullRuns(dir, repo, p.issueId, 'synchronize', actorId, moved.sha)
}

/**
 * A pull request opened, reopened, ready for review, closed, or (from a fork) pushed to: its pull_request workflows,
 * from its head commit. Never throws. A fork's workflow is anyone's code on these runners, so it gets no secrets, and unless both its author and
 * whoever did this can write here, it waits for someone who can to let it run (approveRun), again after each push.
 */
export function actionsOnPull(repo: RepoRow, issueId: number, action: string, actorId: number | null) {
  const pull = findPull(issueId)
  const dir = repoDir(useRuntimeConfig().dataDir, repo.owner, repo.name)!
  if (!pull || !one('SELECT 1 FROM action_runners LIMIT 1'))
    return
  const { authorId, number } = one<{ authorId: number | null, number: number }>('SELECT author_id AS authorId, number FROM issues WHERE id = ?', issueId)!
  const trusted = (id: number | null) => {
    const user = id ? userById(id) : undefined
    return !!user && hasAccess(accessTo(repo, user), 'write')
  }
  const fork = pull.headOwner ? { untrusted: true, held: !trusted(authorId) || !trusted(actorId) } : undefined
  // What waited for the commit before this one isn't worth a look any more.
  for (const old of fork ? heldRuns(issueId) : [])
    cancelRun(old.id)
  // A closed one's branch may be gone already.
  const kept = `refs/pull/${number}/head`
  Promise.resolve(pull.mergedAt ? pull.headSha : refSha(dir, fork ? kept : `refs/heads/${pull.head}`).then(sha => sha ?? refSha(dir, kept)))
    .then(sha => sha ? pullRuns(dir, repo, issueId, action, actorId, sha, fork) : undefined)
    .catch(error => console.warn(`[actions] ${repo.owner}/${repo.name}: ${(error as Error).message}`))
}

async function pullRuns(dir: string, repo: RepoRow, issueId: number, action: string, actorId: number | null, sha: string, fork?: Pick<RunEvent, 'untrusted' | 'held'>) {
  const pull = findPull(issueId)!
  const issue = one<{ number: number, title: string }>('SELECT number, title FROM issues WHERE id = ?', issueId)!
  // Runs check out refs/pull/<n>/head, as on Gitea: kept at the head they test.
  await git(dir, ['update-ref', `refs/pull/${issue.number}/head`, sha])
  // Path filters look at everything the pull request changes, as GitHub's do; unknown lets them through.
  const from = pull.mergedAt ? [pull.mergeBase!, sha] : [`refs/heads/${pull.base}...${sha}`]
  const paths = await git(dir, ['diff', '--name-only', '-z', ...from, '--']).then(out => out.split('\0').filter(Boolean), () => undefined)
  await startRuns(repo, dir, {
    event: 'pull_request',
    action,
    ref: `refs/pull/${issue.number}/head`,
    filterRef: `refs/heads/${pull.base}`,
    sha,
    paths,
    payload: await fullPayload(repo, await pullBody(repo, issueId, action), actorId),
    actorId,
    issueId,
    title: issue.title,
    ...fork,
  })
}

/** A release went out: its `release` workflows, from the tag's commit. Never throws. */
export async function actionsOnRelease(repo: RepoRow, tag: string, body: NonNullable<ReturnType<typeof releaseBody>>, actorId: number | null) {
  const dir = repoDir(useRuntimeConfig().dataDir, repo.owner, repo.name)!
  const sha = await refSha(dir, `refs/tags/${tag}`)
  if (!sha)
    return
  await startRuns(repo, dir, {
    event: 'release',
    action: body.release.prerelease ? 'prereleased' : 'released',
    ref: `refs/tags/${tag}`,
    filterRef: `refs/tags/${tag}`,
    sha,
    payload: await fullPayload(repo, body, actorId),
    actorId,
    title: body.release.name || tag,
  }).catch(error => console.warn(`[actions] ${repo.owner}/${repo.name}: ${(error as Error).message}`))
}

/** "Run workflow" (workflow_dispatch): a workflow from a branch's head, with the inputs given. */
export async function dispatchWorkflow(repo: RepoRow, dir: string, workflow: string, branch: string, inputs: Record<string, string>, actorId: number) {
  const sha = (await git(dir, ['rev-parse', '--verify', '--quiet', '--end-of-options', `refs/heads/${branch}`]).catch(() => '')).trim()
  if (!sha)
    throw createError({ statusCode: 404, message: t('No branch {branch}', { branch }) })
  const [id] = await startRuns(repo, dir, {
    event: 'workflow_dispatch',
    ref: `refs/heads/${branch}`,
    filterRef: `refs/heads/${branch}`,
    sha,
    payload: await fullPayload(repo, { inputs, ref: `refs/heads/${branch}`, workflow }, actorId),
    actorId,
    title: t('Run by hand on {branch}', { branch }),
    workflow,
  })
  return id
}
