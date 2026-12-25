import type { Blame, Commit } from '../../shared/types/git'
import { Buffer } from 'node:buffer'
import { execFile, spawn } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { readdir, readFile, rm, stat, writeFile } from 'node:fs/promises'
import { isIP } from 'node:net'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { createInterface } from 'node:readline'
import { promisify } from 'node:util'
import { publicAddresses } from './outbound.ts'

// No Nitro auto-imports in this file: test/git.test.ts runs it with plain node.

const run = promisify(execFile)

// Output we parse must not depend on the server's git config (diff.noprefix, color.ui=always …), and paths from users
// are file names, not pathspecs: `*` or `:(top)` in one matches nothing special. Its messages in English, and a search
// that knows "Č" is a "č": without a UTF-8 locale (as in the Docker image) git knows a to z only.
export const gitEnv = { ...process.env, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1', GIT_TERMINAL_PROMPT: '0', GIT_LITERAL_PATHSPECS: '1', LC_ALL: 'C.UTF-8', LANGUAGE: '' }

export interface GitOptions {
  /** Fails past this much output (default 16 MB). */
  maxBuffer?: number
  /** Written to git's stdin. */
  input?: string | Buffer
  env?: Record<string, string>
  /** Milliseconds; 30 s by default. */
  timeout?: number
}

/**
 * git in a bare repo. Arguments as an array, never through a shell; put `--end-of-options` before refs and `--` before
 * paths that came from a user, or a branch named `--output=…` becomes an option. Fails past `maxBuffer` or 30 s.
 */
export async function gitRaw(dir: string, args: string[], { maxBuffer = 16 * 1024 * 1024, input, env, timeout = 30_000 }: GitOptions = {}) {
  const running = run('git', ['--git-dir', dir, ...args], { env: env ? { ...gitEnv, ...env } : gitEnv, maxBuffer, timeout, encoding: 'buffer' })
  // git may stop reading early (it failed, or has what it needs): its exit code says so, not a broken pipe here.
  running.child.stdin?.on('error', () => {}).end(input)
  return (await running).stdout
}

export const git = async (dir: string, args: string[], options?: GitOptions) => (await gitRaw(dir, args, options)).toString()

/** For output too big to hold: raw files, archives. */
export function gitStream(dir: string, args: string[]) {
  return spawn('git', ['--git-dir', dir, ...args], { env: gitEnv, stdio: ['ignore', 'pipe', 'ignore'] }).stdout
}

/** Whether git takes `ref` (refs/heads/…, refs/tags/…) as a ref's name: no spaces, `..`, `~`, `^`, `:` and so on. */
export async function isRefName(ref: string) {
  // The system starts no program with a NUL in what it's given.
  return ref.startsWith('refs/') && !ref.includes('\0') && run('git', ['check-ref-format', ref], { env: gitEnv }).then(() => true, () => false)
}

/** A new empty bare repo, its HEAD on main. */
export async function gitInit(dir: string) {
  await run('git', ['init', '--bare', '--quiet', '--initial-branch=main', dir], { env: gitEnv })
}

/** Another server's repository, as git reaches it. */
export interface Remote {
  auth?: { username: string, password: string }
  /** An admin chose the address: it may be on this network. */
  internal?: boolean
  /** Milliseconds; ten minutes by default. */
  timeout?: number
}

/**
 * git's environment for talking to another server: https or http only (no file://, ext::, ssh or local paths), no
 * redirects, credentials as a header, not in the arguments or any config file, and unless `internal` only an address on
 * the internet, looked up here and pinned (the name may say something else by the time git asks).
 */
async function remoteEnv(address: string, { auth, internal }: Remote) {
  const url = URL.parse(address)
  const web = url && /^https?:$/.test(url.protocol)
  const addresses = web && !internal ? await publicAddresses(url.hostname) : []
  if (web && !internal && !addresses.length)
    throw new Error(t('{host} isn\'t on the internet', { host: url.hostname }))
  const pinned = addresses.map(a => isIP(a) === 6 ? `[${a}]` : a).join(',')
  const config = [
    ['protocol.allow', 'never'],
    ['protocol.https.allow', 'always'],
    ['protocol.http.allow', 'always'],
    ['http.followRedirects', 'false'],
    ...(pinned && !isIP(url!.hostname.replace(/^\[|\]$/g, '')) ? [['http.curloptResolve', `${url!.hostname}:${url!.port || (url!.protocol === 'https:' ? 443 : 80)}:${pinned}`]] : []),
    ...(auth ? [['http.extraHeader', `Authorization: Basic ${Buffer.from(`${auth.username}:${auth.password}`).toString('base64')}`]] : []), // i18n: a header
  ]
  return { ...gitEnv, GIT_CONFIG_COUNT: String(config.length), ...Object.fromEntries(config.flatMap(([key, value], i) => [[`GIT_CONFIG_KEY_${i}`, key], [`GIT_CONFIG_VALUE_${i}`, value]])) }
}

/** git's own complaint from a failed run, without the command line (it holds paths on this server). */
function complaint(error: unknown, fallback: string) {
  const stderr = String((error as { stderr?: string }).stderr ?? '')
  // Refused credentials, or none for a private repo: git would have asked, but prompts are off.
  if (/could not read (?:Username|Password)|Authentication failed/.test(stderr))
    return new Error(t('The server refused the username and password or token (or needs them)'))
  return new Error(stderr.split('\n').find(l => l.startsWith('fatal:'))?.slice(7) || fallback)
}

/**
 * A bare copy of a remote repository's branches and tags: an import (remoteEnv's rules). The remote isn't kept.
 * Throws git's own complaint.
 */
export async function cloneBare(url: string, dir: string, remote: Remote = {}) {
  // New repository → Import clones in the request, so 10 minutes at most; migrations (imports.ts) run in the
  // background and give it longer.
  await run('git', ['clone', '--bare', '--quiet', '--', url, dir], { env: await remoteEnv(url, remote), timeout: remote.timeout ?? 600_000 }).catch(error => {
    throw complaint(error, t('The clone failed'))
  })
  await run('git', ['--git-dir', dir, 'remote', 'remove', 'origin'], { env: gitEnv })
}

/**
 * A fork: a bare clone of a repo on this disk, its branches and tags. The objects are hardlinked (git's --local), so it
 * takes no room at first, and nothing is shared afterwards: either one can be deleted.
 */
export async function cloneLocal(from: string, dir: string) {
  await run('git', ['clone', '--bare', '--local', '--quiet', '--', from, dir], { env: gitEnv, timeout: 600_000 })
  await run('git', ['--git-dir', dir, 'remote', 'remove', 'origin'], { env: gitEnv })
}

/**
 * A new repo from a commit (a full SHA) of another one on this disk: its files as one first commit on `branch`, without
 * the history they come from. Its objects are read from there while the commit is made and packed here, then only here.
 */
export async function startFrom(from: string, sha: string, dir: string, branch: string, author: Person, message = 'Initial commit') { // i18n: a commit message, as git words it
  await gitInit(dir)
  const env = { GIT_ALTERNATE_OBJECT_DIRECTORIES: join(resolve(from), 'objects') }
  const commit = (await git(dir, ['commit-tree', `${sha}^{tree}`], { input: message, env: { ...who(author), ...env } })).trim()
  await git(dir, ['symbolic-ref', 'HEAD', `refs/heads/${branch}`])
  await git(dir, ['update-ref', `refs/heads/${branch}`, commit, ''], { env })
  await git(dir, ['repack', '-a', '-d', '--quiet'], { env, timeout: 600_000 })
}

/**
 * A branch's commits from another repo on this disk (a fork's, into its upstream): into the ref `to`, or with no ref at
 * all (to compare it; git prunes them in a while if nothing keeps them). The branch is one listRefs found there.
 */
export async function fetchLocal(dir: string, from: string, branch: string, to?: string) {
  const ref = `refs/heads/${branch}`
  await run('git', ['--git-dir', dir, 'fetch', '--quiet', '--no-tags', '--no-write-fetch-head', '--', from, to ? `+${ref}:${to}` : ref], { env: gitEnv, timeout: 600_000 })
}

/** Refs from another server (remoteEnv's rules), no tags: an import's pull request heads. Throws git's complaint. */
export async function fetchRefs(dir: string, url: string, refspecs: string[], remote: Remote = {}) {
  await run('git', ['--git-dir', dir, 'fetch', '--quiet', '--no-tags', '--', url, ...refspecs], { env: await remoteEnv(url, remote), timeout: remote.timeout ?? 600_000 }).catch(error => {
    throw complaint(error, t('The fetch failed'))
  })
}

/** A pull mirror catches up: its branches and tags become the source's, deleted ones go too (remoteEnv's rules). */
export async function fetchMirror(dir: string, url: string, remote: Remote = {}) {
  await run('git', ['--git-dir', dir, 'fetch', '--prune', '--quiet', '--', url, '+refs/heads/*:refs/heads/*', '+refs/tags/*:refs/tags/*'], { env: await remoteEnv(url, remote), timeout: remote.timeout ?? 600_000 }).catch(error => {
    throw complaint(error, 'The fetch failed')
  })
}

/** What a remote's branches and tags are at (remoteEnv's rules); none when it doesn't say. */
export async function remoteTips(url: string, remote: Remote = {}) {
  const { stdout } = await run('git', ['ls-remote', '--heads', '--tags', '--quiet', '--', url], { env: await remoteEnv(url, remote), timeout: 60_000, maxBuffer: 64 * 1024 * 1024 }).catch(() => ({ stdout: '' }))
  return [...new Set(String(stdout).split('\n').filter(Boolean).map(line => line.slice(0, line.indexOf('\t'))))]
}

/**
 * A push mirror gets this repo's branches and tags as they are here, deleted ones too (remoteEnv's rules). Not
 * refs/pull/* (GitHub refuses them). Git LFS files go before it: sendCopyLfs.
 */
export async function pushToMirror(dir: string, url: string, remote: Remote = {}) {
  await run('git', ['--git-dir', dir, 'push', '--prune', '--quiet', '--', url, '+refs/heads/*:refs/heads/*', '+refs/tags/*:refs/tags/*'], { env: await remoteEnv(url, remote), timeout: remote.timeout ?? 600_000 }).catch(error => {
    throw complaint(error, 'The push failed')
  })
}

/** The first commit of an empty repo: one file on main. Returns the commit's SHA. */
export async function commitFirstFile(dir: string, path: string, content: string, author: Person, message = 'Initial commit') { // i18n: a commit message, as git words it
  const blob = (await git(dir, ['hash-object', '-w', '--stdin'], { input: content })).trim()
  const tree = (await git(dir, ['mktree'], { input: `100644 blob ${blob}\t${path}\n` })).trim()
  const commit = (await git(dir, ['commit-tree', tree, '-m', message], { env: who(author) })).trim()
  await git(dir, ['update-ref', 'refs/heads/main', commit, ''])
  return commit
}

// GitHub's rule: letters, digits, '-', '_' and '.', not starting with a dot (no '..', no hidden folders).
const NAME = /^[\w-][\w.-]*$/
// An owner may be a subgroup: its whole path (acme/platform), each part a name.
const OWNER = /^[\w-][\w.-]*(?:\/[\w-][\w.-]*)*$/

/** The repo's folder, or undefined for a name that isn't one (`..`, `a/b`). Doesn't check that it exists. */
export function repoDir(root: string, owner: string, name: string) {
  return OWNER.test(owner) && NAME.test(name) ? join(root, 'repos', owner, `${name}.git`) : undefined
}

export async function isRepo(dir: string) {
  return (await stat(join(dir, 'objects')).catch(() => null))?.isDirectory() ?? false
}

/** Every DATA_DIR/repos/<owner>/<name>.git. */
export async function listRepos(root: string) {
  const ls = (dir: string) => readdir(dir, { withFileTypes: true }).then(d => d.filter(e => e.isDirectory()).map(e => e.name), () => [])
  const owners = (await ls(join(root, 'repos'))).filter(o => NAME.test(o))
  const repos = await Promise.all(owners.map(async owner => (await ls(join(root, 'repos', owner)))
    // A repo's wiki (<name>.wiki.git, server/utils/wiki.ts) is part of it, not a repo of its own.
    .filter(f => f.endsWith('.git') && !f.endsWith('.wiki.git') && NAME.test(f))
    .map(f => ({ owner, name: f.slice(0, -4) }))))
  return repos.flat()
}

/**
 * A repo's upkeep: a full `git gc` while it has packs but no bitmap (what a push or an import leaves: one pack), else
 * `git maintenance run --auto`, which only works past git's thresholds. The bitmap made a full clone of git/git ~20%
 * faster (8 → 6 s); its gc took 5 s on 4 cores, most repos well under one. A bare repo's gc writes the bitmap.
 */
export async function housekeep(dir: string) {
  const packs = await readdir(join(dir, 'objects/pack')).catch(() => [] as string[])
  const unbitmapped = packs.some(f => f.endsWith('.pack')) && !packs.some(f => f.endsWith('.bitmap'))
  await git(dir, unbitmapped ? ['gc', '--quiet'] : ['maintenance', 'run', '--auto', '--quiet'], { timeout: 30 * 60_000 })
}

const housekeeping = new Map<string, ReturnType<typeof setTimeout>>()

/** housekeep a minute after the last push or import, once however many come meanwhile. */
export function housekeepSoon(dir: string) {
  clearTimeout(housekeeping.get(dir))
  housekeeping.set(dir, setTimeout(() => {
    housekeeping.delete(dir)
    housekeep(dir).catch(error => console.warn(`[housekeep] ${dir}: ${error.message}`))
  }, 60_000).unref())
}

/** What a repo takes on disk, in bytes: its packs, loose objects and garbage (`git count-objects`). */
export async function repoSize(dir: string) {
  const out = await git(dir, ['count-objects', '-v']).catch(() => '')
  const kib = (key: string) => Number(new RegExp(`^${key}: (\\d+)`, 'm').exec(out)?.[1] ?? 0)
  return (kib('size') + kib('size-pack') + kib('size-garbage')) * 1024
}

// git init's placeholder.
const DEFAULT_DESCRIPTION = /^Unnamed repository/

export async function readDescription(dir: string) {
  const text = (await readFile(join(dir, 'description'), 'utf8').catch(() => '')).trim()
  return DEFAULT_DESCRIPTION.test(text) ? '' : text
}

export interface Ref { name: string, full: string, commit: string, kind: 'branch' | 'tag' }

/**
 * Results kept by key, the least recently used dropped past `max`, for what never changes once computed (a commit's
 * tree, a file's blame at a commit). The promise is what's kept, so requests for the same key at once share one git
 * process; a failure isn't kept. ponytail: bounded by count, not bytes; the callers keep `max` small for big values.
 */
export function memo<V>(max: number) {
  const kept = new Map<string, Promise<V>>()
  return (key: string, compute: () => Promise<V>) => {
    let value = kept.get(key)
    if (value)
      kept.delete(key)
    else
      value = compute()
    kept.set(key, value)
    value.catch(() => kept.delete(key))
    if (kept.size > max)
      kept.delete(kept.keys().next().value!)
    return value
  }
}

/** A full SHA, whose tree and history never change (a branch name's do). */
const FULL_SHA = /^[0-9a-f]{40}(?:[0-9a-f]{24})?$/

/** Branches and tags, each with the commit it points to (an annotated tag's, not the tag object). */
async function readRefs(dir: string): Promise<Ref[]> {
  const out = await git(dir, ['for-each-ref', '--format=%(refname)%00%(if)%(*objectname)%(then)%(*objectname)%(else)%(objectname)%(end)', 'refs/heads', 'refs/tags'])
  return out.split('\n').filter(Boolean).map(line => {
    const [full = '', commit = ''] = line.split('\0')
    const kind = full.startsWith('refs/heads/') ? 'branch' : 'tag'
    return Object.freeze({ name: full.slice(kind === 'branch' ? 11 : 10), full, commit, kind })
  })
}

// Every repo page reads the refs, some twice: kept until they change instead of a for-each-ref each time. git changes a
// ref by renaming its file into its folder or rewriting packed-refs, so those folders' and packed-refs' times say
// whether anything moved; a new folder (feature/x) changes its parent's. Times are coarse (a few ms), so refs read
// within a second of a change aren't kept. A reftable repo keeps its refs elsewhere and is read every time.
const refsKept = new Map<string, { dirs: string[], stamp: string, refs: readonly Ref[] }>()
const SETTLED_MS = 1000

/** The folders loose refs live in, refs/heads and refs/tags and every one below them. */
async function refFolders(dir: string) {
  const folders: string[] = []
  const walk = async (path: string): Promise<void> => {
    const entries = await readdir(path, { withFileTypes: true }).catch(() => null)
    if (!entries)
      return
    folders.push(path)
    await Promise.all(entries.filter(e => e.isDirectory()).map(e => walk(join(path, e.name))))
  }
  await Promise.all([walk(join(dir, 'refs/heads')), walk(join(dir, 'refs/tags'))])
  return folders
}

/** What the ref files look like now, or undefined if something changed too recently to tell the next change apart. */
async function refsStamp(dir: string, folders: string[]) {
  const now = Date.now()
  // The two top folders by name too: one that doesn't exist yet ('-') changes the stamp when it appears.
  const parts = await Promise.all([join(dir, 'packed-refs'), join(dir, 'refs/heads'), join(dir, 'refs/tags'), ...folders].map(async path => {
    const s = await stat(path).catch(() => null)
    if (!s)
      return '-'
    return now - s.mtimeMs < SETTLED_MS ? null : `${s.ino}:${s.mtimeMs}:${s.size}`
  }))
  return parts.includes(null) ? undefined : parts.join('|')
}

export async function listRefs(dir: string): Promise<readonly Ref[]> {
  if (await stat(join(dir, 'reftable')).then(() => true, () => false))
    return readRefs(dir)
  const kept = refsKept.get(dir)
  if (kept && await refsStamp(dir, kept.dirs) === kept.stamp)
    return kept.refs
  const dirs = await refFolders(dir)
  const before = await refsStamp(dir, dirs)
  const refs = await readRefs(dir)
  // Kept only if nothing moved while they were read.
  if (before && before === await refsStamp(dir, dirs)) {
    refsKept.delete(dir)
    refsKept.set(dir, { dirs, stamp: before, refs })
    if (refsKept.size > 200)
      refsKept.delete(refsKept.keys().next().value!)
  }
  return refs
}

/** HEAD's branch, or the first one if HEAD points nowhere. */
export async function defaultBranch(dir: string, refs: readonly Ref[]) {
  // HEAD's own file, as git reads it, instead of a process; reftable leaves refs/heads/.invalid there.
  let head = await readFile(join(dir, 'HEAD'), 'utf8').then(text => text.startsWith('ref: ') ? text.slice(5).trim() : '', () => '')
  if (head === 'refs/heads/.invalid')
    head = (await git(dir, ['symbolic-ref', '--quiet', 'HEAD']).catch(() => '')).trim()
  const branches = refs.filter(r => r.kind === 'branch')
  return (branches.find(r => r.full === head) ?? branches[0])?.name ?? null
}

/**
 * The ref a URL's `<ref>/<path>` starts with. Refs can contain slashes (feature/login/src/app.ts), so the longest ref
 * that the spec is or starts with, as GitHub does.
 */
export function matchRef(refs: readonly Ref[], spec: string) {
  let best: Ref | undefined
  for (const r of refs) {
    if ((spec === r.name || spec.startsWith(`${r.name}/`)) && r.name.length > (best?.name.length ?? -1))
      best = r
  }
  return best
}

/** `<ref>/<path>` from a URL: the ref by name or a commit SHA, its commit, and the path; undefined if no such ref. */
export async function resolveSpec(dir: string, spec: string) {
  const ref = matchRef(await listRefs(dir), spec)
  if (ref)
    return { ref: ref.name, commit: ref.commit, path: spec.slice(ref.name.length + 1) }
  const [first = '', ...rest] = spec.split('/')
  // Hex only, so it can't be an option or a revision expression (HEAD~2, main@{1}).
  if (!/^[0-9a-f]{4,64}$/i.test(first))
    return
  const commit = (await git(dir, ['rev-parse', '--verify', '--quiet', `${first}^{commit}`]).catch(() => '')).trim()
  return commit ? { ref: first, commit, path: rest.join('/') } : undefined
}

export interface GitEntry { mode: string, type: 'tree' | 'blob' | 'commit', sha: string, size: number }
const entriesKept = memo<GitEntry | undefined>(2000)

/** One entry of a tree by its path: its type, object and size; undefined if there's none. Kept for a full SHA. */
export async function treeEntry(dir: string, commit: string, path: string) {
  // git fails for a path that leaves the repository; there's nothing there, that's all.
  if (!isSafePath(path))
    return
  const read = async () => {
    // <mode> SP <type> SP <object> SP <size, padded> TAB <path> NUL
    const out = await git(dir, ['ls-tree', '-l', '-z', '--end-of-options', commit, '--', path])
    const [meta = '', name] = out.split('\0')[0]!.split('\t')
    if (name !== path)
      return
    const [mode, type, sha, size] = meta.split(/ +/)
    return { mode: mode!, type: type as GitEntry['type'], sha: sha!, size: Number(size) || 0 }
  }
  return FULL_SHA.test(commit) ? entriesKept(`${dir}\0${commit}\0${path}`, read) : read()
}

const countsKept = memo<number>(256)

/** How many commits lead to `commit`, kept for a full SHA (git/git's 80k take git a moment). */
export async function countCommits(dir: string, commit: string) {
  const read = async () => Number(await git(dir, ['rev-list', '--count', '--end-of-options', commit]))
  return FULL_SHA.test(commit) ? countsKept(`${dir}\0${commit}`, read) : read()
}

// Fields apart by the unit separator, commits by the record separator: neither appears in names or subjects.
const LOG_FORMAT = '--format=%H%x1f%s%x1f%an%x1f%ae%x1f%aI%x1e'

export function parseLog(out: string): Commit[] {
  return out.split('\x1E').map(s => s.trim()).filter(Boolean).map(record => {
    const [sha = '', subject = '', author = '', email = '', date = ''] = record.split('\x1F')
    return { sha, subject, author, email, date }
  })
}

// A page of history (51 commits) is ~10 KB; a compare's 250, ~50 KB.
const logsKept = memo<Commit[]>(128)

/**
 * Commits from `commit` back, those that touched `path` if one is given, and only those `range` (a SHA) lacks. Kept
 * when both are full SHAs: a commit's history never changes. Callers get the kept array: copy before changing it.
 */
export async function log(dir: string, commit: string, { path = '', skip = 0, count = 30, range = '', message = '', author = '' } = {}) {
  // No commit holds a NUL, and the system starts no program with one in what it's given.
  if (`${message}${author}`.includes('\0'))
    return []
  // Plain words in any case, not patterns: a commit with "[ci]" is found by it.
  const only = [...(message ? [`--grep=${message}`] : []), ...(author ? [`--author=${author}`] : []), ...(message || author ? ['-i', '-F'] : [])]
  const args = ['log', LOG_FORMAT, `--skip=${skip}`, `-n${count}`, ...only, '--end-of-options', commit, ...(range ? [`^${range}`] : [])]
  const read = async () => parseLog(await git(dir, path ? [...args, '--', path] : args))
  return FULL_SHA.test(commit) && (!range || FULL_SHA.test(range)) ? logsKept([dir, commit, path, skip, count, range, message, author].join('\0'), read) : read()
}

const renamesKept = memo<{ sha: string, path: string } | undefined>(256)

/**
 * What a file was called before the commit (a full SHA) that gave it this path, and the commit before that one, where
 * its history goes on: a log of a path ends where it was renamed. Undefined if it began there.
 */
export function renamedFrom(dir: string, commit: string, path: string) {
  return renamesKept([dir, commit, path].join('\0'), async () => {
    // R<how alike> NUL <old path> NUL <new path> NUL
    const renames = (await git(dir, ['diff-tree', '-r', '-M', '-z', '--no-commit-id', '--name-status', '--diff-filter=R', '--end-of-options', commit], { timeout: 10_000 }).catch(() => '')).split('\0')
    const at = renames.findIndex((name, i) => i % 3 === 2 && name === path)
    if (at < 0)
      return
    return { sha: (await git(dir, ['rev-parse', '--verify', `${commit}^`])).trim(), path: renames[at - 1]! }
  })
}

const lastKept = memo<Record<string, Commit>>(64)

/**
 * The last commit to change each entry of the folder `path` at `commit` (a full SHA), by name, kept. First one walk of
 * the folder's recent history, everything each commit changed, stopped once every name has one; what that leaves is
 * old, and a second walk asks git for those names alone, back to the first commit. The second is cheap per commit only
 * with few names left, so the first goes far: on git/git (83,000 commits) 30,000 leaves ~30; 5,000 left hundreds and
 * ran into the timeout.
 *
 * The walks take the newest commit that changed a name, but on a side branch a merge may not have kept that change, or
 * changed the entry again (two branches' edits brought together): then that commit's version of the entry isn't this
 * one, and `git log -1` answers for it, following merges as git and GitHub do (~130 of git/git's top 563). All of it:
 * git/git's top folder 2 s, t/ (1,204 entries) 3.7 s.
 */
export function lastCommits(dir: string, commit: string, path: string, names: string[]) {
  return lastKept([dir, commit, path].join('\0'), async () => {
    const left = new Set(names)
    const found: Record<string, Commit> = {}
    const prefix = path ? `${path}/` : ''
    await walkChanges(dir, ['-n30000', '--end-of-options', commit, '--', ...path ? [path] : []], prefix, left, found)
    if (left.size)
      await walkChanges(dir, ['--end-of-options', commit, '--', ...[...left].map(name => prefix + name)], prefix, left, found)
    // cat-file's lines can't hold a name with a newline: those keep the walk's answer.
    const named = Object.keys(found).filter(name => !name.includes('\n'))
    const lines = named.flatMap(name => [`${found[name]!.sha}:${prefix}${name}`, `${commit}:${prefix}${name}`])
    // Failing, the walk's answers stand.
    const ids = (await git(dir, ['cat-file', '--batch-check=%(objectname)'], { input: `${lines.join('\n')}\n`, timeout: 10_000 }).catch(() => '')).split('\n')
    const recheck = named.filter((_, i) => ids[2 * i] !== ids[2 * i + 1])
    // Four at a time: each is a git process.
    await Promise.all(Array.from({ length: 4 }, async () => {
      for (let name = recheck.pop(); name !== undefined; name = recheck.pop()) {
        const [last] = await log(dir, commit, { path: prefix + name, count: 1 })
        if (last)
          found[name] = last
      }
    }))
    return found
  })
}

/** `git log` with these arguments, newest first: the first commit to change each name in `left` goes into `found`. */
function walkChanges(dir: string, args: string[], prefix: string, left: Set<string>, found: Record<string, Commit>) {
  return new Promise<void>((resolve, reject) => {
    // A commit: \x1e, its fields apart by \x1f, then NUL; then the paths it changed, each ended by NUL.
    const child = spawn('git', ['--git-dir', dir, 'log', '--format=%x1e%H%x1f%s%x1f%an%x1f%ae%x1f%aI', '--name-only', '-z', '--no-renames', ...args], { env: gitEnv, stdio: ['ignore', 'pipe', 'ignore'], timeout: 10_000 })
    const take = (record: string) => {
      const [header = '', ...paths] = record.split('\0')
      const [sha = '', subject = '', author = '', email = '', date = ''] = header.split('\x1F')
      for (const changed of paths) {
        const name = changed.replace(/^\n/, '').slice(prefix.length).split('/')[0]!
        if (left.delete(name))
          found[name] = { sha, subject, author, email, date }
      }
    }
    let rest = ''
    child.stdout.setEncoding('utf8')
    child.stdout.on('data', (chunk: string) => {
      const records = (rest + chunk).split('\x1E')
      rest = records.pop()!
      records.forEach(take)
      if (!left.size)
        child.kill()
    })
    child.on('close', () => {
      if (left.size)
        take(rest)
      resolve()
    })
    child.on('error', reject)
  })
}

export interface GrepFile { path: string, matches: { line: number, text: string }[] }

/** A `path:` word of a search (codeQuery) for git: any case; with a star the whole path, else a part of it. */
function pathspec(path: string) {
  const plain = path.replace(/[?[\\]/g, '\\$&').replace(/\*{2,}/g, '*')
  return `:(icase)${plain.includes('*') ? plain : `*${plain}*`}`
}

export interface GrepOptions {
  /** Only in files whose path fits one of these. */
  paths?: string[]
  perFile?: number
  maxBuffer?: number
  timeout?: number
}

/**
 * Lines containing `query` (as typed, any case) at `commit`, at most `perFile` a file, text files only. Stops at
 * `maxBuffer` of output or after `timeout` and says it was cut short. ponytail: git grep reads every blob each time; an
 * index (zoekt) if big repos get slow.
 */
export async function grep(dir: string, commit: string, query: string, { paths = [], perFile = 5, maxBuffer = 1024 * 1024, timeout = 15_000 }: GrepOptions = {}) {
  let out: string
  let truncated = false
  if ([query, ...paths].some(s => s.includes('\0')))
    return { files: [] as GrepFile[], truncated }
  try {
    out = await git(dir, ['grep', '-n', '-I', '-z', '-i', '-F', `--max-count=${perFile}`, '-e', query, '--end-of-options', commit, ...(paths.length ? ['--', ...paths.map(pathspec)] : [])], {
      maxBuffer,
      timeout,
      env: { GIT_LITERAL_PATHSPECS: '0' },
    })
  }
  catch (error) {
    const { code, stdout, killed } = error as { code?: number | string, stdout?: Buffer, killed?: boolean }
    if (code === 1)
      return { files: [] as GrepFile[], truncated }
    if (code !== 'ERR_CHILD_PROCESS_STDIO_MAXBUFFER' && !killed)
      throw error
    // The last line may be cut in half.
    out = String(stdout).slice(0, String(stdout).lastIndexOf('\n') + 1)
    truncated = true
  }
  const files: GrepFile[] = []
  // <commit>:<path> NUL <line> NUL <text>; the path can hold a ':' too, so the commit is cut off by its length.
  for (const record of out.split('\n')) {
    const [where = '', line, ...text] = record.split('\0')
    if (!line)
      continue
    const path = where.slice(commit.length + 1)
    if (files.at(-1)?.path !== path)
      files.push({ path, matches: [] })
    files.at(-1)!.matches.push({ line: Number(line), text: text.join('\0').slice(0, 500) })
  }
  return { files, truncated }
}

/** An epoch and a zone like +0130 as ISO in that zone, the way git's %aI shows a commit's date. */
function isoAt(epoch: number, tz: string) {
  const minutes = (tz.startsWith('-') ? -1 : 1) * (Number(tz.slice(1, 3)) * 60 + Number(tz.slice(3, 5)))
  return `${new Date((epoch + minutes * 60) * 1000).toISOString().slice(0, 19)}${tz.slice(0, 3)}:${tz.slice(3, 5)}`
}

/**
 * `git blame --porcelain`: each line is a "<sha> <old> <new> [<count>]" header, the commit's fields the first time it
 * shows up ("author …", "summary …"), then the line itself after a tab. Neighbouring lines of one commit become a hunk.
 */
export function parseBlame(out: string): Blame {
  const fields: Record<string, Record<string, string>> = {}
  const hunks: Blame['hunks'] = []
  let sha = ''
  for (const line of out.split('\n')) {
    if (line.startsWith('\t')) {
      const last = hunks.at(-1)
      if (last?.sha === sha)
        last.lines.push(line.slice(1))
      else
        hunks.push({ sha, lines: [line.slice(1)] })
      continue
    }
    const header = /^([0-9a-f]{40,64}) \d+ \d+/.exec(line)
    if (header) {
      sha = header[1]!
      fields[sha] ??= {}
      continue
    }
    const space = line.indexOf(' ')
    if (sha && space > 0)
      fields[sha]![line.slice(0, space)] = line.slice(space + 1)
  }
  const commits = Object.fromEntries(Object.entries(fields).map(([sha, f]) => [sha, {
    sha,
    subject: f.summary ?? '',
    author: f.author ?? '',
    email: (f['author-mail'] ?? '').replace(/^<|>$/g, ''),
    date: isoAt(Number(f['author-time']), f['author-tz'] ?? '+0000'),
  }]))
  // "previous <sha> <path>"; a path git has to quote (a quote or a newline in it) is left out.
  const before = Object.fromEntries(Object.entries(fields).flatMap(([sha, { previous = '' }]) => {
    const [, at, path] = /^([0-9a-f]{40,64}) ([^"].*)$/.exec(previous) ?? []
    return at ? [[sha, { sha: at, path: path! }]] : []
  }))
  return { commits, hunks, before }
}

const IGNORED = '.git-blame-ignore-revs'

/**
 * Who last changed each line of a file, passing over the commits .git-blame-ignore-revs lists (one that only formatted
 * everything), as GitHub does.
 */
export async function blame(dir: string, commit: string, path: string): Promise<Blame> {
  // No --end-of-options: blame then takes the path after -- for a revision. The commit is a full SHA, never an option.
  const ask = async (...args: string[]) => parseBlame(await git(dir, ['-c', 'core.quotePath=false', 'blame', '--porcelain', ...args, commit, '--', path], { maxBuffer: 64 * 1024 * 1024 }))
  const list = await treeEntry(dir, commit, IGNORED)
  if (list?.type !== 'blob' || list.size > 1024 * 1024)
    return ask()
  // git takes it as a file only.
  const file = join(tmpdir(), `kova-ignore-${randomBytes(8).toString('hex')}`)
  try {
    await writeFile(file, await gitRaw(dir, ['cat-file', 'blob', list.sha]))
    // Something in it that git can't read is no reason to show nothing.
    return await ask(`--ignore-revs-file=${file}`).then(found => ({ ...found, ignoring: true }), () => ask())
  }
  finally {
    await rm(file, { force: true })
  }
}

/**
 * What an SSH client asks to run: `git-upload-pack '/owner/repo.git'` (ssh:// URLs) or `git-receive-pack 'owner/repo'`
 * (git@host:owner/repo). The service and the repo, or undefined for anything else: no shell, no other command.
 */
export function parseSshCommand(command: string) {
  const match = /^(git-upload-pack|git-receive-pack) '\/?([\w-][\w.-]*(?:\/[\w-][\w.-]*)*)\/([\w-][\w.-]*?)(?:\.git)?\/?'$/.exec(command.trim())
  return match ? { service: match[1] as 'git-upload-pack' | 'git-receive-pack', owner: match[2]!, name: match[3]! } : undefined
}

/**
 * git-lfs over SSH asks for an HTTP address and a token to use there: `git-lfs-authenticate owner/repo.git upload`
 * (the path quoted or not). The repo and whether it wants to upload, or undefined for anything else.
 */
export function parseLfsCommand(command: string) {
  const match = /^git-lfs-authenticate ('?)\/?([\w-][\w.-]*(?:\/[\w-][\w.-]*)*)\/([\w-][\w.-]*?)(?:\.git)?\/?\1 (download|upload)$/.exec(command.trim())
  return match ? { owner: match[2]!, name: match[3]!, upload: match[4] === 'upload' } : undefined
}

/** `date`: when an author wrote it, for a commit that takes over someone's; now without. */
export interface Person { name: string, email: string, date?: string }
function who(author: Person, committer = author) {
  // git commits for no one whose name is only what it takes off a name's ends (".", "<>"): their address then.
  const name = (person: Person) => /[^\p{Cc}\s.,:;<>"\\']/u.test(person.name) ? person.name.replaceAll('\0', '') : person.email
  return {
    GIT_AUTHOR_NAME: name(author),
    GIT_AUTHOR_EMAIL: author.email,
    ...(author.date && { GIT_AUTHOR_DATE: author.date }),
    GIT_COMMITTER_NAME: name(committer),
    GIT_COMMITTER_EMAIL: committer.email,
  }
}

/**
 * Merges `head` into `base` in memory (`git merge-tree`, no worktree): the merged tree, or the paths in conflict and
 * `marked`, the tree with conflict markers in them (to resolve from). Both are full SHAs.
 */
export async function mergeTree(dir: string, base: string, head: string) {
  try {
    // -z: a path as it is, not "\304\215.txt" in quotes.
    return { tree: (await git(dir, ['merge-tree', '--write-tree', '-z', '--name-only', '--no-messages', base, head])).split('\0')[0]!.trim(), conflicts: [] as string[] }
  }
  catch (error) {
    // Exit 1: conflicts. The first is still a tree, with conflict markers; then the paths.
    const out = String((error as { stdout?: Buffer }).stdout ?? '')
    if ((error as { code?: number }).code !== 1 || !out)
      throw error
    const [marked = '', ...paths] = out.split('\0')
    return { tree: null, conflicts: [...new Set(paths.filter(Boolean))], marked }
  }
}

/** A commit of `tree` with these parents; its SHA. A message (a pull request's title is in it) can hold no NUL. */
export async function commitTree(dir: string, tree: string, parents: string[], message: string, author: Person, committer?: Person) {
  return (await git(dir, ['commit-tree', tree, ...parents.flatMap(p => ['-p', p])], { input: message.replaceAll('\0', ''), env: who(author, committer) })).trim()
}

/**
 * A path inside a repo: no empty, `.`, `..` or `.git` parts (any case, and `.git.` or `.git ` that Windows reads as it),
 * no leading slash. `update-index --index-info` takes `.git/config` as is, so this is checked here.
 */
export function isSafePath(path: string) {
  return !path.includes('\0') && path.split('/').every(part => part && part !== '.' && part !== '..' && part.toLowerCase().replace(/[. ]+$/, '') !== '.git')
}

/** A file to write (`content`), delete (`content: null`) or move here from another path (`from`) in a commit. */
export type FileChange = { path: string, content: string | Buffer | null } | { path: string, from: string }

/**
 * A commit on `parent` (null: the first one) with these files changed, without a worktree: a throwaway index file,
 * `read-tree`, `update-index`, `write-tree`, `commit-tree`. Returns its SHA; moves no branch. A changed file keeps
 * its mode (executable stays executable). git refuses paths with `..`, `.git` or a leading slash.
 */
export async function commitFiles(dir: string, parent: string | null, changes: FileChange[], message: string, author: Person, committer?: Person, parents = parent ? [parent] : []) {
  const bad = changes.flatMap(c => 'from' in c ? [c.path, c.from] : [c.path]).find(p => !isSafePath(p))
  if (bad !== undefined)
    throw new Error(t('Not a path in a repository: {path}', { path: bad }))
  const env = { GIT_INDEX_FILE: join(tmpdir(), `kova-index-${randomBytes(8).toString('hex')}`) }
  const zero = '0'.repeat(parent?.length ?? 40)
  try {
    if (parent)
      await git(dir, ['read-tree', parent], { env })
    const lines: string[] = []
    for (const change of changes) {
      if ('from' in change) {
        const old = parent && await treeEntry(dir, parent, change.from)
        if (!old || old.type !== 'blob')
          throw new Error(t('No file at {path}', { path: change.from }))
        lines.push(`${old.mode} ${old.sha}\t${change.path}`, `0 ${zero}\t${change.from}`)
      }
      else if (change.content === null) {
        lines.push(`0 ${zero}\t${change.path}`)
      }
      else {
        const blob = (await git(dir, ['hash-object', '-w', '--stdin'], { input: change.content })).trim()
        const old = parent && await treeEntry(dir, parent, change.path)
        lines.push(`${old && old.type === 'blob' ? old.mode : '100644'} ${blob}\t${change.path}`)
      }
    }
    // NUL-separated, so a path can hold any character git allows.
    await git(dir, ['update-index', '-z', '--index-info'], { env, input: lines.map(l => `${l}\0`).join('') })
    const tree = (await git(dir, ['write-tree'], { env })).trim()
    return await commitTree(dir, tree, parents, message, author, committer)
  }
  finally {
    await rm(env.GIT_INDEX_FILE, { force: true })
  }
}

/** Moves a ref from `old` to `sha`: fails if it moved meanwhile (someone pushed), so nothing is lost. */
export async function updateRef(dir: string, ref: string, sha: string, old: string) {
  await git(dir, ['update-ref', ref, sha, old])
}

export interface CommitTally { name: string, commits: number, weeks: number[] }
const talliesKept = memo<CommitTally[]>(24)

/**
 * Who made the commits up to this one (a full SHA; without merges), the most first: how many, and how many in each of
 * the `weeks` weeks from `start` (seconds) on. Read line by line, so a long history isn't held at once.
 * ponytail: all of it is read once per SHA and week (git/git ~1 s, Linux ~15 s); keep the counts per commit range if
 * someone hosts a Linux.
 */
export function commitTally(dir: string, commit: string, start: number, weeks: number) {
  return talliesKept([dir, commit, start, weeks].join('\0'), async () => {
    const people = new Map<string, CommitTally>()
    for await (const line of createInterface({ input: gitStream(dir, ['log', '--no-merges', '--format=%at %aN', '--end-of-options', commit]) })) {
      const at = line.indexOf(' ')
      const name = line.slice(at + 1)
      let person = people.get(name)
      if (!person)
        people.set(name, person = { name, commits: 0, weeks: Array.from<number>({ length: weeks }).fill(0) })
      person.commits++
      const week = Math.floor((Number(line.slice(0, at)) - start) / (7 * 86_400))
      if (week >= 0 && week < weeks)
        person.weeks[week]!++
    }
    return [...people.values()].sort((a, b) => b.commits - a.commits)
  })
}

/** Gives a branch another name, in one step (or not at all); `head`: it's what HEAD points to, so that follows. */
export async function renameBranch(dir: string, from: { full: string, commit: string }, to: string, head: boolean) {
  const ref = `refs/heads/${to}`
  // Prepared together: git refuses both when the new name is taken or the branch moved.
  await git(dir, ['update-ref', '--stdin'], { input: `start\ndelete ${from.full} ${from.commit}\ncreate ${ref} ${from.commit}\nprepare\ncommit\n` })
  if (head)
    await git(dir, ['symbolic-ref', 'HEAD', ref])
}

/** Deletes a ref if it's still at `old`. */
export async function deleteRef(dir: string, ref: string, old: string) {
  await git(dir, ['update-ref', '-d', ref, old])
}

/**
 * The commits mergeBase..head replayed on `baseBranch` (a rebase without a worktree, `git replay`): the new tip, or
 * undefined if one of them conflicts, or is a merge (git replay takes none). Nothing is moved; the caller updates the
 * branch.
 */
export async function rebaseOnto(dir: string, baseBranch: string, mergeBase: string, head: string, committer: Person) {
  if ((await git(dir, ['rev-list', '-n1', '--merges', `${mergeBase}..${head}`])).trim())
    return
  try {
    const out = await git(dir, ['replay', '--ref-action=print', '--advance', baseBranch, `${mergeBase}..${head}`], { env: who(committer) })
    return /^update \S+ ([0-9a-f]+)/m.exec(out)?.[1]
  }
  catch (error) {
    if ((error as { code?: number }).code === 1)
      return undefined
    throw error
  }
}

/**
 * One commit's change on top of `onto` once more ('pick', git cherry-pick) or taken out of it again ('revert'), without
 * a worktree: the new commit's SHA; moves no branch. A merge's change is what it brought into its first parent. A pick
 * stays its author's. null: something there touches the same lines; undefined: nothing would change (it's in already).
 */
export async function transplant(dir: string, how: 'pick' | 'revert', commit: { sha: string, parent: string }, onto: string, me: Person) {
  const [from, to] = how === 'pick' ? [commit.parent, commit.sha] : [commit.sha, commit.parent]
  const tree = await git(dir, ['merge-tree', '--write-tree', '--no-messages', '--name-only', '--merge-base', from, onto, to]).then(out => out.trim(), (error: { code?: number }) => {
    if (error.code !== 1)
      throw error
    return null
  })
  if (tree === null)
    return null
  if (tree === (await git(dir, ['rev-parse', `${onto}^{tree}`])).trim())
    return undefined
  const [name = '', email = '', date = '', message = ''] = (await git(dir, ['show', '-s', '--format=%an%x1f%ae%x1f%aI%x1f%B', commit.sha])).split('\x1F')
  // As git words them.
  return how === 'pick'
    ? commitTree(dir, tree, [onto], `${message.trim()}\n\n(cherry picked from commit ${commit.sha})\n`, { name, email, date }, me)
    : commitTree(dir, tree, [onto], `Revert "${message.trim().split('\n')[0]}"\n\nThis reverts commit ${commit.sha}.\n`, me)
}

/** Branch protection patterns: a name, or `*` for any run of characters (release/*, *-stable). */
export function matchesPattern(pattern: string, branch: string) {
  const [first = '', ...rest] = pattern.split('*')
  const last = rest.pop()
  if (last === undefined)
    return pattern === branch
  const end = branch.length - last.length
  if (first.length > end || !branch.startsWith(first) || !branch.endsWith(last))
    return false
  // Each part at the first place it fits, which leaves the most for the next: no trying again, as a regular expression
  // would (for minutes, with enough stars).
  let at = first.length
  return rest.every(part => {
    const found = branch.indexOf(part, at)
    at = found + part.length
    return found >= 0 && at <= end
  })
}

/**
 * The pre-receive hook git runs for HTTP and SSH pushes (core.hooksPath on their command line, never in the repos).
 * The app decides what this person may do and passes it in FORGE_RULES (JSON: [{ pattern, push, force, delete }], and { tag, pattern, push });
 * the hook only looks at what git knows: is the branch deleted, is it a force push. The file has no extension, so
 * Node reads it as CommonJS or, under a package.json with "type": "module" (a data folder inside this project), as
 * an ES module: process.getBuiltinModule works in both. `node` is the server's own executable.
 */
export function preReceiveHook(node: string) {
  return `#!${node}
// Branch protection: written by the app on start (server/utils/git.ts preReceiveHook), any edit is overwritten.
const { execFileSync } = process.getBuiltinModule('node:child_process')
const rules = JSON.parse(process.env.FORGE_RULES || '[]')
const zero = /^0+$/
// As matchesPattern in the app.
const match = (pattern, branch) => {
  const [first, ...rest] = pattern.split('*')
  const last = rest.pop()
  if (last === undefined)
    return pattern === branch
  const end = branch.length - last.length
  if (first.length > end || !branch.startsWith(first) || !branch.endsWith(last))
    return false
  let at = first.length
  return rest.every(part => {
    const found = branch.indexOf(part, at)
    at = found + part.length
    return found >= 0 && at <= end
  })
}
const ancestor = (a, b) => { try { execFileSync('git', ['merge-base', '--is-ancestor', a, b]); return true } catch { return false } }
const refused = []
for (const line of process.getBuiltinModule('node:fs').readFileSync(0, 'utf8').split('\\n').filter(Boolean)) {
  const [old, sha, ref] = line.split(' ')
  if (ref.startsWith('refs/tags/')) {
    const tag = ref.slice(10)
    const rule = rules.find(r => r.tag && match(r.pattern, tag))
    if (rule && !rule.push)
      refused.push(tag + ' is protected: you can\\'t ' + (zero.test(old) ? 'make' : zero.test(sha) ? 'delete' : 'move') + ' it.')
    continue
  }
  if (!ref.startsWith('refs/heads/'))
    continue
  const branch = ref.slice(11)
  const rule = rules.find(r => !r.tag && match(r.pattern, branch))
  if (!rule)
    continue
  if (zero.test(sha)) {
    if (!rule.delete)
      refused.push(branch + ' is protected: it can\\'t be deleted.')
  }
  else if (!rule.push) {
    refused.push(branch + ' is protected: changes go in through a pull request.')
  }
  else if (!zero.test(old) && !rule.force && !ancestor(old, sha)) {
    refused.push(branch + ' is protected: no force-push.')
  }
}
if (refused.length) {
  console.error(refused.join('\\n'))
  process.exit(1)
}
`
}

/**
 * The post-receive hook, plain sh: it says what a push changed in FORGE_PUSHED, for afterPush, and answers the push with
 * the link to each branch's pull request, or to open one (FORGE_WEB, the repo they go into; FORGE_PULLS, its open ones as
 * "12:branch"). In a fork FORGE_BASE and FORGE_OWNER name the upstream's branch and the fork's owner. FORGE_NEW: the
 * repo's name, if this is the first push to it; its first branch becomes the default one.
 */
export function postReceiveHook() {
  return `#!/bin/sh
# Written by the app on start (server/utils/git.ts postReceiveHook), any edit is overwritten.
cat >> "$FORGE_PUSHED"
read -r head < HEAD
head=\${head#ref: refs/heads/}
# An empty repository's first branch is its default one, whatever it's called: HEAD says main until there is one, and a
# clone would have nothing to check out.
if [ ! -e "refs/heads/$head" ] && ! git rev-parse --verify --quiet HEAD > /dev/null; then
  for name in main master "$(sed -n 's|^[^ ]* [^ ]*[1-9a-f][^ ]* refs/heads/||p' "$FORGE_PUSHED" | head -n 1)"; do
    if [ -n "$name" ] && git rev-parse --verify --quiet "refs/heads/$name" > /dev/null; then
      git symbolic-ref HEAD "refs/heads/$name"
      head=$name
      break
    fi
  done
fi
[ -z "$FORGE_NEW" ] || printf '\\n%s is here now:\\n  %s\\n\\n' "$FORGE_NEW" "$FORGE_WEB"
said=0
while read -r old sha ref; do
  branch=\${ref#refs/heads/}
  # Not the default branch, a tag, a deleted one, or a name that would need escaping in an address; three at most.
  case "$ref" in "refs/heads/$head" | *[!A-Za-z0-9._/-]*) continue ;; refs/heads/*) ;; *) continue ;; esac
  case "$sha" in *[!0]*) ;; *) continue ;; esac
  [ -n "$FORGE_WEB" ] && [ "$said" -lt 3 ] || continue
  said=$((said + 1))
  number=
  for pull in $FORGE_PULLS; do
    [ "\${pull#*:}" = "$branch" ] && number=\${pull%%:*}
  done
  if [ -n "$number" ]; then
    printf '\\nPull request #%s:\\n  %s/pull/%s\\n\\n' "$number" "$FORGE_WEB" "$number"
  else
    printf '\\nOpen a pull request for %s:\\n  %s/compare/%s...%s%s\\n\\n' "$branch" "$FORGE_WEB" "\${FORGE_BASE:-$head}" "$FORGE_OWNER" "$branch"
  fi
done < "$FORGE_PUSHED"
`
}
