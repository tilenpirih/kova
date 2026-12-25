import type { H3Event } from 'h3'
import type { Readable } from 'node:stream'
import { Buffer } from 'node:buffer'
import { createHmac, timingSafeEqual } from 'node:crypto'
import { createReadStream, createWriteStream } from 'node:fs'
import { mkdir, readdir, rm, stat } from 'node:fs/promises'
import { dirname, join, relative, sep } from 'node:path'
import { pipeline } from 'node:stream/promises'
import { createGunzip } from 'node:zlib'

// CI artifacts: what a job keeps with actions/upload-artifact, for later jobs of its run (download-artifact) and for
// people on the run's page. Two protocols, as Gitea and Forgejo speak them:
//  - v3 (actions/upload-artifact@v3): a "file container" under ACTIONS_RUNTIME_URL, which act_runner points at
//    /api/actions_pipeline/ (server/api/actions_pipeline). Files go up one by one, in chunks, some gzipped; kept as a
//    folder.
//  - v4 (forgejo/upload-artifact@v4, christopherhx/gitea-upload-artifact@v4: the official v4 refuses any host but
//    GitHub's): Twirp at /twirp/… (server/routes/twirp), then the zip to a signed URL as Azure blocks; kept as one zip.
// Both authenticate with ACTIONS_RUNTIME_TOKEN, a JWT naming the run and the job (runtimeToken).

export interface ArtifactJob { id: number, runId: number, repoId: number }
export interface ArtifactRow { id: number, runId: number, jobId: number | null, name: string, version: number, size: number, done: number, createdAt: string, expiresAt: string }
const COLUMNS = 'id, run_id AS runId, job_id AS jobId, name, version, size, done, created_at AS createdAt, expires_at AS expiresAt'

const MAX_DAYS = 90

const json = (o: object) => Buffer.from(JSON.stringify(o)).toString('base64url')
const hmac = (key: string, body: string) => createHmac('sha256', key).update(body).digest('base64url')

/**
 * ACTIONS_RUNTIME_TOKEN for a job (act_runner takes it from the task's gitea_runtime_token): a JWT, as the v4 toolkit
 * reads the run and job from its `scp`. Signed with the job's token hash, not sign.ts's key, so it holds across a
 * restart and ends with the job.
 */
export function runtimeToken(jobId: number, runId: number, tokenHash: string) {
  const body = `${json({ alg: 'HS256', typ: 'JWT' })}.${json({ scp: `Actions.Results:${runId}:${jobId}`, run: runId, job: jobId })}`
  return `${body}.${hmac(tokenHash, body)}`
}

/** The running job whose runtime token came with the request (Authorization: Bearer); undefined otherwise. */
export function artifactJob(event: H3Event): ArtifactJob | undefined {
  const [header, payload, given] = (/^Bearer (\S+)$/i.exec(getHeader(event, 'authorization') ?? '')?.[1] ?? '').split('.')
  if (!header || !payload || !given)
    return
  let claims: { job?: unknown }
  try {
    claims = JSON.parse(Buffer.from(payload, 'base64url').toString())
  }
  catch {
    return
  }
  const job = one<ArtifactJob & { tokenHash: string | null }>(
    `SELECT j.id, j.run_id AS runId, r.repo_id AS repoId, j.token_hash AS tokenHash FROM action_jobs j JOIN action_runs r ON r.id = j.run_id
     WHERE j.id = ? AND j.status = 'running'`,
    Number(claims.job),
  )
  const want = job?.tokenHash ? Buffer.from(hmac(job.tokenHash, `${header}.${payload}`)) : undefined
  if (!job || !want || want.length !== Buffer.byteLength(given) || !timingSafeEqual(want, Buffer.from(given)))
    return
  return { id: job.id, runId: job.runId, repoId: job.repoId }
}

export const artifactDir = (repoId: number, id: number) => join(uploadsDir(repoId), 'actions', 'artifacts', String(id))

/** GitHub's rule for names: no " : < > | * ? \ / or line breaks. */
export const validArtifactName = (name: string) => name.length > 0 && name.length <= 255 && !/[":<>|*?\\/\r\n]/.test(name)

export const artifactByName = (runId: number, name: string) => one<ArtifactRow>(`SELECT ${COLUMNS} FROM action_artifacts WHERE run_id = ? AND name = ?`, runId, name)
export const artifactById = (runId: number, id: number) => one<ArtifactRow>(`SELECT ${COLUMNS} FROM action_artifacts WHERE run_id = ? AND id = ?`, runId, id)

/** A run's finished artifacts, for its page and for download-artifact (of one protocol: each lists its own). */
export function runArtifacts(runId: number, version?: number) {
  return all<ArtifactRow>(
    `SELECT ${COLUMNS} FROM action_artifacts WHERE run_id = ? AND done = 1 ${version ? 'AND version = ?' : ''} ORDER BY name`,
    ...(version ? [runId, version] : [runId]),
  )
}

/**
 * The artifact `name` for `job` to upload into: a new one, or (v3) the one of that name, which steps and jobs of a run
 * fill together, as on GitHub. v4 refuses a name taken by a finished one (upload-artifact deletes it first to overwrite);
 * an unfinished one of the same job, a retried upload, starts over. Undefined when the name is taken.
 */
export async function openArtifact(job: ArtifactJob, name: string, version: 3 | 4, days?: number) {
  const expires = new Date(Date.now() + Math.min(Math.max(Math.round(days || MAX_DAYS), 1), MAX_DAYS) * 86_400_000).toISOString().replace(/\.\d+Z$/, 'Z')
  // One statement, not a look and then an insert: two jobs of a matrix open the same one at the same moment.
  const made = run('INSERT INTO action_artifacts (run_id, job_id, name, version, expires_at) VALUES (?, ?, ?, ?, ?) ON CONFLICT DO NOTHING', job.runId, job.id, name, version, expires).changes
  const artifact = artifactByName(job.runId, name)!
  if (made)
    return artifact
  if (artifact.version !== version || (version === 4 && (artifact.done || artifact.jobId !== job.id)))
    return
  if (version === 4)
    await rm(artifactDir(job.repoId, artifact.id), { recursive: true, force: true })
  run('UPDATE action_artifacts SET expires_at = max(expires_at, ?) WHERE id = ?', expires, artifact.id)
  return artifact
}

/** `path` (with `/`) inside `root`; undefined for one that would leave it or isn't a plain relative path. */
export function within(root: string, path: string) {
  const parts = path.split('/')
  if (parts.some(p => !p || p === '.' || p === '..' || p.includes('\\') || p.includes('\0')))
    return
  return join(root, ...parts)
}

/** Writes `body` into `file` from `start` on: a chunk of an upload. The first one starts the file over. */
export async function writeChunk(file: string, start: number, body: Readable) {
  await mkdir(dirname(file), { recursive: true })
  await pipeline(body, createWriteStream(file, { flags: start === 0 ? 'w' : 'r+', start }))
}

/** Every file under `dir`, as paths with `/`, sorted. */
export async function filesUnder(dir: string) {
  const entries = await readdir(dir, { recursive: true, withFileTypes: true }).catch(() => [])
  return entries.filter(e => e.isFile()).map(e => relative(dir, join(e.parentPath, e.name)).split(sep).join('/')).sort()
}

/**
 * v3: a job's upload is done (its PATCH). The files it sent gzipped (gzip-<job>/) are unpacked beside the others
 * (files/), so every file is plain from then on; the artifact's size is what's there now.
 */
export async function finishV3(artifact: ArtifactRow, job: ArtifactJob) {
  const dir = artifactDir(job.repoId, artifact.id)
  const gzipped = join(dir, `gzip-${job.id}`)
  for (const path of await filesUnder(gzipped)) {
    const to = join(dir, 'files', ...path.split('/'))
    await mkdir(dirname(to), { recursive: true })
    await pipeline(createReadStream(join(gzipped, ...path.split('/'))), createGunzip(), createWriteStream(to))
  }
  await rm(gzipped, { recursive: true, force: true })
  const files = join(dir, 'files')
  let size = 0
  for (const path of await filesUnder(files))
    size += (await stat(join(files, ...path.split('/')))).size
  run('UPDATE action_artifacts SET done = 1, size = ? WHERE id = ?', size, artifact.id)
}

/** A block's file: its id (base64, as Azure sends it) in hex, which any file system takes. */
export const blockFile = (id: string) => Buffer.from(id, 'base64').toString('hex').slice(0, 200) || 'empty'

/** v4: the blocks the upload sent, joined in the order its block list gives, become artifact.zip. */
export async function joinBlocks(dir: string, ids: string[]) {
  const out = createWriteStream(join(dir, 'artifact.zip'))
  try {
    for (const id of ids) {
      const block = createReadStream(join(dir, 'blocks', blockFile(id)))
      await pipeline(block, out, { end: false })
    }
  }
  finally {
    await new Promise(resolve => out.end(resolve))
  }
  await rm(join(dir, 'blocks'), { recursive: true, force: true })
}

/** Removes an artifact, files and all. */
export async function deleteArtifact(repoId: number, id: number) {
  run('DELETE FROM action_artifacts WHERE id = ?', id)
  await rm(artifactDir(repoId, id), { recursive: true, force: true })
}

/** Artifacts past their days, and uploads left unfinished for a day (the job died). Each minute, on one worker. */
export async function deleteExpiredArtifacts() {
  const dayAgo = new Date(Date.now() - 86_400_000).toISOString().replace(/\.\d+Z$/, 'Z')
  const gone = all<{ id: number, repoId: number }>(
    `SELECT a.id, r.repo_id AS repoId FROM action_artifacts a JOIN action_runs r ON r.id = a.run_id WHERE a.expires_at < ? OR (a.done = 0 AND a.created_at < ?)`,
    now(),
    dayAgo,
  )
  for (const a of gone)
    await deleteArtifact(a.repoId, a.id)
}
