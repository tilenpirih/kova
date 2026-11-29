import type { Buffer } from 'node:buffer'
import type { Blame, Commit } from '../../shared/types/git'
import { execFile, spawn } from 'node:child_process'
import { readdir, readFile, stat } from 'node:fs/promises'
import { join } from 'node:path'
import { promisify } from 'node:util'

// No Nitro auto-imports in this file: test/git.test.ts runs it with plain node.

const run = promisify(execFile)

// Output we parse must not depend on the server's git config (diff.noprefix, color.ui=always …), and paths from users
// are file names, not pathspecs: `*` or `:(top)` in one matches nothing special.
export const gitEnv = { ...process.env, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1', GIT_TERMINAL_PROMPT: '0', GIT_LITERAL_PATHSPECS: '1' }

export interface GitOptions {
  /** Fails past this much output (default 16 MB). */
  maxBuffer?: number
  /** Written to git's stdin. */
  input?: string | Buffer
  env?: Record<string, string>
}

/**
 * git in a bare repo. Arguments as an array, never through a shell; put `--end-of-options` before refs and `--` before
 * paths that came from a user, or a branch named `--output=…` becomes an option. Fails past `maxBuffer` or 30 s.
 */
export async function gitRaw(dir: string, args: string[], { maxBuffer = 16 * 1024 * 1024, input, env }: GitOptions = {}) {
  const running = run('git', ['--git-dir', dir, ...args], { env: env ? { ...gitEnv, ...env } : gitEnv, maxBuffer, timeout: 30_000, encoding: 'buffer' })
  running.child.stdin?.end(input)
  return (await running).stdout
}

export const git = async (dir: string, args: string[], options?: GitOptions) => (await gitRaw(dir, args, options)).toString()

/** For output too big to hold: raw files, archives. */
export function gitStream(dir: string, args: string[]) {
  return spawn('git', ['--git-dir', dir, ...args], { env: gitEnv, stdio: ['ignore', 'pipe', 'ignore'] }).stdout
}

/** A new empty bare repo, its HEAD on main. */
export async function gitInit(dir: string) {
  await run('git', ['init', '--bare', '--quiet', '--initial-branch=main', dir], { env: gitEnv })
}

/** The first commit of an empty repo: one file on main. Returns the commit's SHA. */
export async function commitFirstFile(dir: string, path: string, content: string, author: { name: string, email: string }, message = 'Initial commit') {
  const blob = (await git(dir, ['hash-object', '-w', '--stdin'], { input: content })).trim()
  const tree = (await git(dir, ['mktree'], { input: `100644 blob ${blob}\t${path}\n` })).trim()
  const who = { GIT_AUTHOR_NAME: author.name, GIT_AUTHOR_EMAIL: author.email, GIT_COMMITTER_NAME: author.name, GIT_COMMITTER_EMAIL: author.email }
  const commit = (await git(dir, ['commit-tree', tree, '-m', message], { env: who })).trim()
  await git(dir, ['update-ref', 'refs/heads/main', commit, ''])
  return commit
}

// GitHub's rule: letters, digits, '-', '_' and '.', not starting with a dot (no '..', no hidden folders).
const NAME = /^[\w-][\w.-]*$/

/** The repo's folder, or undefined for a name that isn't one (`..`, `a/b`). Doesn't check that it exists. */
export function repoDir(root: string, owner: string, name: string) {
  return NAME.test(owner) && NAME.test(name) ? join(root, 'repos', owner, `${name}.git`) : undefined
}

export async function isRepo(dir: string) {
  return (await stat(join(dir, 'objects')).catch(() => null))?.isDirectory() ?? false
}

/** Every DATA_DIR/repos/<owner>/<name>.git. */
export async function listRepos(root: string) {
  const ls = (dir: string) => readdir(dir, { withFileTypes: true }).then(d => d.filter(e => e.isDirectory()).map(e => e.name), () => [])
  const owners = (await ls(join(root, 'repos'))).filter(o => NAME.test(o))
  const repos = await Promise.all(owners.map(async owner => (await ls(join(root, 'repos', owner)))
    .filter(f => f.endsWith('.git') && NAME.test(f))
    .map(f => ({ owner, name: f.slice(0, -4) }))))
  return repos.flat()
}

// git init's placeholder.
const DEFAULT_DESCRIPTION = /^Unnamed repository/

export async function readDescription(dir: string) {
  const text = (await readFile(join(dir, 'description'), 'utf8').catch(() => '')).trim()
  return DEFAULT_DESCRIPTION.test(text) ? '' : text
}

export interface Ref { name: string, full: string, commit: string, kind: 'branch' | 'tag' }

/** Branches and tags, each with the commit it points to (an annotated tag's, not the tag object). */
export async function listRefs(dir: string): Promise<Ref[]> {
  const out = await git(dir, ['for-each-ref', '--format=%(refname)%00%(if)%(*objectname)%(then)%(*objectname)%(else)%(objectname)%(end)', 'refs/heads', 'refs/tags'])
  return out.split('\n').filter(Boolean).map(line => {
    const [full = '', commit = ''] = line.split('\0')
    const kind = full.startsWith('refs/heads/') ? 'branch' : 'tag'
    return { name: full.slice(kind === 'branch' ? 11 : 10), full, commit, kind }
  })
}

/** HEAD's branch, or the first one if HEAD points nowhere. */
export async function defaultBranch(dir: string, refs: Ref[]) {
  const head = (await git(dir, ['symbolic-ref', '--quiet', 'HEAD']).catch(() => '')).trim()
  const branches = refs.filter(r => r.kind === 'branch')
  return (branches.find(r => r.full === head) ?? branches[0])?.name ?? null
}

/**
 * The ref a URL's `<ref>/<path>` starts with. Refs can contain slashes (feature/login/src/app.ts), so the longest ref
 * that the spec is or starts with, as GitHub does.
 */
export function matchRef(refs: Ref[], spec: string) {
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

/** One entry of a tree by its path: its type, object and size; undefined if there's none. */
export async function treeEntry(dir: string, commit: string, path: string) {
  // <mode> SP <type> SP <object> SP <size, padded> TAB <path> NUL
  const out = await git(dir, ['ls-tree', '-l', '-z', '--end-of-options', commit, '--', path])
  const [meta = '', name] = out.split('\0')[0]!.split('\t')
  if (name !== path)
    return
  const [, type, sha, size] = meta.split(/ +/)
  return { type: type as 'tree' | 'blob' | 'commit', sha: sha!, size: Number(size) || 0 }
}

// Fields apart by the unit separator, commits by the record separator: neither appears in names or subjects.
const LOG_FORMAT = '--format=%H%x1f%s%x1f%an%x1f%ae%x1f%aI%x1e'

export function parseLog(out: string): Commit[] {
  return out.split('\x1E').map(s => s.trim()).filter(Boolean).map(record => {
    const [sha = '', subject = '', author = '', email = '', date = ''] = record.split('\x1F')
    return { sha, subject, author, email, date }
  })
}

/** Commits from `commit` back, those that touched `path` if one is given. */
export async function log(dir: string, commit: string, { path = '', skip = 0, count = 30 } = {}) {
  const args = ['log', LOG_FORMAT, `--skip=${skip}`, `-n${count}`, '--end-of-options', commit]
  return parseLog(await git(dir, path ? [...args, '--', path] : args))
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
  return { commits, hunks }
}
