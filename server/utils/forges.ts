// Other forges' APIs, for migrations (server/utils/imports.ts): GitHub (and GitHub Enterprise), GitLab, Gitea and
// Forgejo (Gitea's API), and another Kova. Each one's repos, labels, milestones, issues and pull requests with their
// comments, and releases, in one shape. No Nitro auto-imports here: test/forges.test.ts runs it with plain node.

import { outbound } from './outbound.ts'

export type Service = 'github' | 'gitlab' | 'gitea' | 'kova'
export const SERVICES: Record<Service, string> = { github: 'GitHub', gitlab: 'GitLab', gitea: 'Gitea', kova: 'Kova' }

/**
 * Where from: the server's address (https://github.com, https://gitlab.example.com) and a token there. `internal`: an
 * admin asked, so it may be on this network (outbound.ts).
 */
export interface Source { service: Service, url: string, token: string, internal?: boolean }

export interface ForgeUser { login: string, id: string, url: string }
export interface RemoteRepo { fullName: string, name: string, description: string, private: boolean, cloneUrl: string, wiki: boolean, topics: string[] }
// What only a Kova has is optional in these: exports.ts writes the same shapes.
export interface RemoteLabel { name: string, color: string, description: string, removeOnClose?: boolean }
export interface RemoteMilestone { title: string, description: string, dueOn: string | null, closedAt: string | null }
/** A board's column. */
export interface RemoteColumn { name: string }
export interface RemotePull {
  head: string
  base: string
  /** The base's commit it was opened (or last compared) against: where its diff starts from, as GitHub shows it. */
  baseSha: string | null
  mergeSha: string | null
  mergedAt: string | null
  mergedBy: ForgeUser | null
  draft: boolean
}
export interface RemoteIssue {
  /** Its number here. */
  number: number
  /** Its number there (GitLab numbers merge requests apart from issues): `*` in the forge's pullRefs. */
  ref: number
  title: string
  body: string
  author: ForgeUser | null
  createdAt: string
  updatedAt: string
  closedAt: string | null
  labels: string[]
  milestone: string | null
  assignees: ForgeUser[]
  confidential: boolean
  pull: RemotePull | null
  estimateMinutes?: number | null
  /** 'YYYY-MM-DD'. */
  dueOn?: string | null
  /** On top of the list; only those who can write comment on it. */
  pinned?: boolean
  locked?: boolean
  /** Its column on the board, by name, and its place in it. */
  column?: string | null
  position?: number
}
export type IssueKey = Pick<RemoteIssue, 'number' | 'ref'> & { pull: boolean }
export interface RemoteComment {
  /** The issue's number here. */
  number: number
  author: ForgeUser | null
  body: string
  createdAt: string
  updatedAt: string
  /** On a line of a pull request's diff: the head commit it was written on. */
  line?: { path: string, line: number, startLine: number | null, side: 'additions' | 'deletions', commitSha: string | null }
  /** The conversation on that line is settled. */
  resolved?: boolean
  /** What happened, where it's more than words: 'closed', 'approved' … */
  kind?: string
}
/** Time someone tracked on an issue. */
export interface RemoteTime { number: number, user: ForgeUser | null, startedAt: string, seconds: number, note: string }
export interface RemoteAsset { name: string, size: number, url: string, accept: string }
export interface RemoteRelease { tag: string, title: string, body: string, draft: boolean, prerelease: boolean, createdAt: string, author: ForgeUser | null, assets: RemoteAsset[] }

export interface Forge {
  /** The refs that hold each pull request's head there, `*` its `ref`. */
  pullRefs: string
  me: () => Promise<ForgeUser>
  repos: () => Promise<RemoteRepo[]>
  repo: (fullName: string) => Promise<RemoteRepo>
  labels: (fullName: string) => Promise<RemoteLabel[]>
  milestones: (fullName: string) => Promise<RemoteMilestone[]>
  /** Issues and pull requests, a page at a time. */
  issues: (fullName: string) => AsyncGenerator<RemoteIssue[]>
  /** Their comments, a page at a time. `issues`: what issues() gave (GitLab asks each one for its own). */
  comments: (fullName: string, issues: IssueKey[]) => AsyncGenerator<RemoteComment[]>
  releases: (fullName: string) => Promise<RemoteRelease[]>
  /** The board's columns and tracked time, where a forge has them. */
  columns?: (fullName: string) => Promise<RemoteColumn[]>
  time?: (fullName: string) => AsyncGenerator<RemoteTime[]>
}

export const openForge = (source: Source): Forge => source.service === 'gitlab' ? gitlab(source) : source.service === 'kova' ? kova(source) : githubLike(source)

const web = (source: Source) => source.url.replace(/\/+$/, '')

/** The API's root: GitHub's own host, GitHub Enterprise's /api/v3, GitLab's /api/v4, Gitea's /api/v1, Kova's /api. */
export function apiBase(source: Source) {
  if (source.service === 'gitlab')
    return `${web(source)}/api/v4`
  if (source.service === 'gitea')
    return `${web(source)}/api/v1`
  if (source.service === 'kova')
    return `${web(source)}/api`
  return new URL(source.url).hostname === 'github.com' ? 'https://api.github.com' : `${web(source)}/api/v3`
}

/** A timestamp as this database keeps them (UTC, whole seconds), from any ISO form; null for none. */
export function forgeTime(value?: string | null) {
  const date = new Date(value ?? '')
  return value && !Number.isNaN(date.getTime()) ? date.toISOString().replace(/\.\d+Z$/, 'Z') : null
}

/** A calendar day, from a date or a time (Gitea's are the day's last second there); null for none. */
const forgeDay = (value?: string | null) => /^\d{4}-\d{2}-\d{2}/.exec(value ?? '')?.[0] ?? null

/** A label's colour as #rrggbb (GitHub and Gitea leave out the #); grey for anything else. */
export function labelColor(value?: string | null) {
  const hex = `#${(value ?? '').replace(/^#/, '')}`.toLowerCase()
  return /^#[0-9a-f]{6}$/.test(hex) ? hex : '#cfd3d7'
}

// All of them take a personal access token as a bearer token.
const headers = (source: Source, accept: string) => ({ 'authorization': `Bearer ${source.token}`, accept, 'user-agent': 'Kova' }) // i18n: a header
const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, ms))

/** How long a rate limit says to wait, in ms; undefined when the answer isn't one. */
function rateLimitWait(res: Response) {
  if (res.status !== 403 && res.status !== 429)
    return
  const retry = res.headers.get('retry-after')
  if (retry)
    return Number(retry) * 1000
  if (res.headers.get('x-ratelimit-remaining') === '0' || res.headers.get('ratelimit-remaining') === '0')
    return Math.max(0, Number(res.headers.get('x-ratelimit-reset') ?? res.headers.get('ratelimit-reset')) * 1000 - Date.now()) + 1000
  return res.status === 429 ? 60_000 : undefined
}

/** The answer, or the server's complaint thrown. Waits out a rate limit (an hour at most); never follows a redirect. */
async function request(source: Source, url: string, timeout = 60_000) {
  for (let attempt = 0; ; attempt++) {
    const res = await outbound(url, { headers: headers(source, 'application/json'), signal: AbortSignal.timeout(timeout), internal: source.internal }).catch((error: Error & { cause?: { code?: string } }) => {
      throw new Error(t('Couldn\'t reach {host}: {error}', { host: new URL(url).host, error: error.cause?.code ?? error.message }))
    })
    if (res.ok)
      return res
    const wait = rateLimitWait(res)
    if (wait !== undefined && wait <= 3600_000 && attempt < 3) {
      await sleep(wait)
      continue
    }
    const name = SERVICES[source.service]
    if (res.status === 401)
      throw new Error(t('{service} refused the token', { service: name }))
    if (res.status >= 300 && res.status < 400)
      throw new Error(t('{service} sent {path} elsewhere: check the server\'s address', { service: name, path: new URL(url).pathname }))
    const said = await res.json().then((j: { message?: unknown, error?: unknown }) => j.message ?? j.error, () => '')
    const why = res.status === 404 ? t('not there, or the token can\'t see it') : typeof said === 'string' ? said : JSON.stringify(said)
    const answered = t('{service} answered {status} for {path}', { service: name, status: res.status, path: new URL(url).pathname })
    throw new Error(why ? `${answered}: ${why}` : answered)
  }
}

const get = async <T>(source: Source, url: string) => (await request(source, url)).json() as Promise<T>

/**
 * A list a page at a time, following the Link header's next (GitHub, GitLab and Gitea send one). Never to another host (the token
 * would go along): a server that knows itself by another address (Gitea's ROOT_URL) says so instead of a short list.
 */
async function* pages<T>(source: Source, url: string): AsyncGenerator<T[]> {
  const { origin } = new URL(url)
  for (let next: string | undefined = url; next;) {
    const res = await request(source, next)
    yield await res.json() as T[]
    next = /<([^>]+)>;\s*rel="next"/.exec(res.headers.get('link') ?? '')?.[1]
    if (next && new URL(next).origin !== origin)
      throw new Error(t('{service} calls itself {origin}: give that as the server', { service: SERVICES[source.service], origin: new URL(next).origin }))
  }
}

async function collect<T>(list: AsyncGenerator<T[]>) {
  const out: T[] = []
  for await (const page of list)
    out.push(...page)
  return out
}

const topics = (list?: string[] | null) => (list ?? []).map(t => t.toLowerCase().replace(/[^a-z\d-]+/g, '-')).filter(t => /^[a-z\d][a-z\d-]{0,34}$/.test(t)).slice(0, 20)

/**
 * A release file's answer, its body still to read. Redirects are followed (GitHub's go to a CDN), each to where the
 * source itself may be, and the token goes only to the server's own.
 */
export async function downloadAsset(source: Source, asset: RemoteAsset) {
  const own = new Set([new URL(source.url).host, new URL(apiBase(source)).host])
  let url = new URL(asset.url)
  for (let hop = 0; hop < 5; hop++) {
    if (!/^https?:$/.test(url.protocol))
      throw new Error(t('{host} isn\'t on the internet', { host: url.hostname }))
    const res = await outbound(url, {
      internal: source.internal,
      headers: own.has(url.host) ? headers(source, asset.accept) : { 'accept': asset.accept, 'user-agent': 'Kova' },
      signal: AbortSignal.timeout(3600_000),
    })
    const location = res.headers.get('location')
    if (res.status >= 300 && res.status < 400 && location) {
      url = new URL(location, url)
      continue
    }
    if (!res.ok || !res.body)
      throw new Error(t('{service} answered {status}', { service: SERVICES[source.service], status: res.status }))
    return res
  }
  throw new Error(t('Too many redirects'))
}

interface GhUser { login: string, id: number, html_url?: string }
interface GhRepo { full_name: string, name: string, description: string | null, private: boolean, clone_url: string, has_wiki?: boolean, topics?: string[] }
interface GhIssue {
  number: number
  title: string
  body: string | null
  user: GhUser | null
  created_at: string
  updated_at: string
  closed_at: string | null
  labels?: ({ name: string } | string)[]
  milestone?: { title: string } | null
  assignees?: GhUser[] | null
  pull_request?: unknown
  locked?: boolean
  /** Gitea's: locked, and its place among the pinned ones (0: not pinned). */
  is_locked?: boolean
  pin_order?: number
  /** Gitea's too. */
  due_date?: string | null
}
interface GhPull { number: number, head: { ref: string, label?: string, repo?: { full_name: string } | null }, base: { ref: string, sha?: string, repo?: { full_name: string } | null }, merge_base?: string, merged_at: string | null, merge_commit_sha?: string | null, merged_by?: GhUser | null, draft?: boolean }
interface GhComment { issue_url?: string, pull_request_url?: string, user: GhUser | null, body: string | null, created_at: string, updated_at: string }
interface GhReviewComment extends GhComment { path: string, line?: number | null, original_line?: number | null, start_line?: number | null, original_start_line?: number | null, side?: string, commit_id?: string, original_commit_id?: string }
interface GhReview { id: number, user: GhUser | null, body: string | null, state: string, submitted_at: string | null, comments_count?: number }
/** Gitea's line comments: `position` is the line in the new file, `original_position` in the old one, 0 the other. */
interface GtLineComment { user: GhUser | null, resolver?: GhUser | null, body: string, path: string, position: number, original_position: number, commit_id?: string, created_at: string, updated_at: string }
// GitHub's word, then Gitea's.
const VERDICTS: Record<string, string> = { APPROVED: 'approved', CHANGES_REQUESTED: 'changes_requested', REQUEST_CHANGES: 'changes_requested' }
interface GhRelease { tag_name: string, name: string | null, body: string | null, draft: boolean, prerelease: boolean, created_at: string, published_at: string | null, author: GhUser | null, assets?: { name: string, size: number, url: string, browser_download_url: string }[] }

/** GitHub, and Gitea (Forgejo), whose API mostly follows GitHub's. */
function githubLike(source: Source): Forge {
  const gitea = source.service === 'gitea'
  const api = apiBase(source)
  const per = gitea ? 'limit=50' : 'per_page=100'
  const oldestFirst = gitea ? '' : '&sort=created&direction=asc'
  const person = (u?: GhUser | null): ForgeUser | null => u ? { login: u.login, id: String(u.id), url: u.html_url || `${web(source)}/${u.login}` } : null
  const toRepo = (r: GhRepo): RemoteRepo => ({ fullName: r.full_name, name: r.name, description: r.description ?? '', private: r.private, cloneUrl: r.clone_url, wiki: !!r.has_wiki, topics: topics(r.topics) })
  const numberIn = (url?: string) => Number(/(\d+)$/.exec(url ?? '')?.[1])

  return {
    pullRefs: 'refs/pull/*/head',
    me: async () => person(await get<GhUser>(source, `${api}/user`))!,
    repos: async () => (await collect(pages<GhRepo>(source, `${api}/user/repos?${per}${gitea ? '' : '&sort=full_name'}`))).map(toRepo),
    repo: async repo => toRepo(await get<GhRepo>(source, `${api}/repos/${repo}`)),
    labels: async repo => (await collect(pages<{ name: string, color: string, description?: string }>(source, `${api}/repos/${repo}/labels?${per}`)))
      .map(l => ({ name: l.name, color: labelColor(l.color), description: l.description ?? '' })),
    milestones: async repo => (await collect(pages<{ title: string, description: string | null, due_on: string | null, closed_at: string | null }>(source, `${api}/repos/${repo}/milestones?state=all&${per}`)))
      .map(m => ({ title: m.title, description: m.description ?? '', dueOn: m.due_on?.slice(0, 10) ?? null, closedAt: forgeTime(m.closed_at) })),

    async* issues(repo) {
      // The issues list has pull requests too, without their branches: those come from the pulls list first.
      const pulls = new Map<number, RemotePull>()
      for await (const page of pages<GhPull>(source, `${api}/repos/${repo}/pulls?state=all&${per}`)) {
        for (const p of page) {
          const fork = !p.head.repo || p.head.repo.full_name !== p.base.repo?.full_name
          pulls.set(p.number, {
            // A fork's branch isn't one here: "owner:branch", as GitHub shows it ("unknown" once the fork is gone).
            head: fork ? p.head.label || `unknown:${p.head.ref}` : p.head.ref,
            base: p.base.ref,
            // Gitea works its merge base out itself.
            baseSha: p.merge_base || p.base.sha || null,
            mergeSha: p.merged_at ? p.merge_commit_sha ?? null : null,
            mergedAt: forgeTime(p.merged_at),
            // ponytail: GitHub's and Gitea's lists leave it empty (only a pull request's own page says): a call each if it matters.
            mergedBy: person(p.merged_by),
            draft: !!p.draft,
          })
        }
      }
      const toIssue = (i: GhIssue): RemoteIssue => ({
        number: i.number,
        ref: i.number,
        title: i.title,
        body: i.body ?? '',
        author: person(i.user),
        createdAt: forgeTime(i.created_at)!,
        updatedAt: forgeTime(i.updated_at) ?? forgeTime(i.created_at)!,
        closedAt: forgeTime(i.closed_at),
        labels: (i.labels ?? []).map(l => typeof l === 'string' ? l : l.name),
        milestone: i.milestone?.title ?? null,
        assignees: (i.assignees ?? []).map(person).filter(p => !!p),
        confidential: false,
        locked: !!(i.locked ?? i.is_locked),
        pinned: !!i.pin_order,
        dueOn: forgeDay(i.due_date),
        pull: i.pull_request ? pulls.get(i.number) ?? null : null,
      })
      const seen = new Set<number>()
      for await (const page of pages<GhIssue>(source, `${api}/repos/${repo}/issues?state=all&${per}${oldestFirst}`)) {
        page.forEach(i => seen.add(i.number))
        yield page.map(toIssue)
      }
      // GitHub's issues list leaves out some pull requests (7 of vim-plug's 274): each on its own, one after another (its
      // limit on requests at once).
      for (const n of pulls.keys()) {
        if (!seen.has(n))
          yield [toIssue(await get<GhIssue>(source, `${api}/repos/${repo}/issues/${n}`))]
      }
    },

    async* comments(repo, issues) {
      const base = (c: GhComment) => ({ author: person(c.user), body: c.body ?? '', createdAt: forgeTime(c.created_at)!, updatedAt: forgeTime(c.updated_at) ?? forgeTime(c.created_at)! })
      for await (const page of pages<GhComment>(source, `${api}/repos/${repo}/issues/comments?${per}${oldestFirst}`))
        yield page.map(c => ({ ...base(c), number: numberIn(c.pull_request_url || c.issue_url) }))
      if (!gitea) {
        for await (const page of pages<GhReviewComment>(source, `${api}/repos/${repo}/pulls/comments?${per}${oldestFirst}`)) {
          yield page.map(c => {
            // Where it was written (the original commit and line), so it shows as outdated where the code moved on.
            const line = c.original_line ?? c.line
            const comment = { ...base(c), number: numberIn(c.pull_request_url) }
            if (!line)
              return { ...comment, body: `\`${c.path}\`\n\n${comment.body}` }
            const startLine = c.original_start_line ?? c.start_line ?? null
            return { ...comment, line: { path: c.path, line, startLine, side: c.side === 'LEFT' ? 'deletions' : 'additions', commitSha: c.original_commit_id ?? c.commit_id ?? null } }
          })
        }
      }
      // Reviews, who approved and what they said with it, are each pull request's own list; so are Gitea's line comments,
      // a review at a time.
      for (const { ref: number } of issues.filter(i => i.pull)) {
        const reviews = `${api}/repos/${repo}/pulls/${number}/reviews`
        for await (const page of pages<GhReview>(source, `${reviews}?${per}`)) {
          for (const r of page) {
            const [kind, createdAt] = [VERDICTS[r.state], forgeTime(r.submitted_at)]
            // One not sent yet, or only asked for, has no time or no words.
            if (r.state === 'PENDING' || r.state === 'REQUEST_REVIEW' || !createdAt)
              continue
            if (kind || r.body)
              yield [{ number, kind, author: person(r.user), body: r.body ?? '', createdAt, updatedAt: createdAt }]
            if (!r.comments_count)
              continue
            const said = await get<GtLineComment[]>(source, `${reviews}/${r.id}/comments`)
            yield said.map(c => {
              const old = !c.position
              const line = c.position || c.original_position
              return {
                ...base(c),
                number,
                ...line ? { line: { path: c.path, line, startLine: null, side: old ? 'deletions' : 'additions', commitSha: c.commit_id ?? null }, resolved: !!c.resolver } : {},
              }
            })
          }
        }
      }
    },

    releases: async repo => (await collect(pages<GhRelease>(source, `${api}/repos/${repo}/releases?${per}`))).map(r => ({
      tag: r.tag_name,
      title: r.name || r.tag_name,
      body: r.body ?? '',
      draft: r.draft,
      prerelease: r.prerelease,
      createdAt: forgeTime(r.published_at) ?? forgeTime(r.created_at)!,
      author: person(r.author),
      // GitHub's API sends the file itself for this Accept (a private repo's too); Gitea's download link takes the token.
      assets: (r.assets ?? []).map(a => gitea
        ? { name: a.name, size: a.size, url: a.browser_download_url, accept: '*/*' }
        : { name: a.name, size: a.size, url: a.url, accept: 'application/octet-stream' }),
    })),
  }
}

interface GlUser { username: string, id: number, web_url?: string }
interface GlProject { path_with_namespace: string, path: string, description: string | null, visibility: string, http_url_to_repo: string, wiki_enabled?: boolean, topics?: string[], tag_list?: string[] }
interface GlIssue {
  iid: number
  title: string
  description: string | null
  author: GlUser | null
  created_at: string
  updated_at: string
  closed_at: string | null
  merged_at?: string | null
  labels?: string[]
  milestone?: { title: string } | null
  assignees?: GlUser[] | null
  confidential?: boolean
  discussion_locked?: boolean | null
  due_date?: string | null
}
interface GlMerge extends GlIssue { source_branch: string, target_branch: string, source_project_id: number, target_project_id: number, merge_commit_sha?: string | null, squash_commit_sha?: string | null, merge_user?: GlUser | null, merged_by?: GlUser | null, draft?: boolean, work_in_progress?: boolean }
interface GlNote { body: string, author: GlUser | null, created_at: string, updated_at: string, system: boolean, resolved?: boolean, position?: { new_path: string, old_path: string, new_line: number | null, old_line: number | null, head_sha?: string } | null }
interface GlRelease { tag_name: string, name: string | null, description: string | null, created_at: string, released_at: string | null, upcoming_release?: boolean, author: GlUser | null, assets?: { links?: { name: string, url: string }[] } }

function gitlab(source: Source): Forge {
  const api = apiBase(source)
  const project = (repo: string) => `${api}/projects/${encodeURIComponent(repo)}`
  const person = (u?: GlUser | null): ForgeUser | null => u ? { login: u.username, id: String(u.id), url: u.web_url || `${web(source)}/${u.username}` } : null
  const toRepo = (p: GlProject): RemoteRepo => ({
    fullName: p.path_with_namespace,
    name: p.path,
    description: p.description ?? '',
    private: p.visibility !== 'public',
    cloneUrl: p.http_url_to_repo,
    wiki: p.wiki_enabled !== false,
    topics: topics(p.topics ?? p.tag_list),
  })
  const toIssue = (i: GlIssue, number: number, pull: RemotePull | null): RemoteIssue => ({
    number,
    ref: i.iid,
    title: i.title,
    body: i.description ?? '',
    author: person(i.author),
    createdAt: forgeTime(i.created_at)!,
    updatedAt: forgeTime(i.updated_at) ?? forgeTime(i.created_at)!,
    closedAt: forgeTime(i.closed_at) ?? forgeTime(i.merged_at),
    labels: i.labels ?? [],
    milestone: i.milestone?.title ?? null,
    assignees: (i.assignees ?? []).map(person).filter(p => !!p),
    confidential: !!i.confidential,
    locked: !!i.discussion_locked,
    dueOn: forgeDay(i.due_date),
    pull,
  })

  return {
    pullRefs: 'refs/merge-requests/*/head',
    me: async () => person(await get<GlUser>(source, `${api}/user`))!,
    repos: async () => (await collect(pages<GlProject>(source, `${api}/projects?membership=true&per_page=100&order_by=path&sort=asc`))).map(toRepo),
    repo: async repo => toRepo(await get<GlProject>(source, project(repo))),
    labels: async repo => (await collect(pages<{ name: string, color: string, description: string | null }>(source, `${project(repo)}/labels?per_page=100`)))
      .map(l => ({ name: l.name, color: labelColor(l.color), description: l.description ?? '' })),
    milestones: async repo => (await collect(pages<{ title: string, description: string | null, due_date: string | null, state: string, updated_at: string }>(source, `${project(repo)}/milestones?per_page=100`)))
      .map(m => ({ title: m.title, description: m.description ?? '', dueOn: m.due_date ?? null, closedAt: m.state === 'closed' ? forgeTime(m.updated_at) : null })),

    async* issues(repo) {
      // Merge requests number apart from issues there, and with them here: after the last issue (as Gitea's migration
      // does), so !3 becomes #<last issue + 3>.
      let last = 0
      for await (const page of pages<GlIssue>(source, `${project(repo)}/issues?scope=all&per_page=100&order_by=created_at&sort=asc`)) {
        last = Math.max(last, ...page.map(i => i.iid))
        yield page.map(i => toIssue(i, i.iid, null))
      }
      for await (const page of pages<GlMerge>(source, `${project(repo)}/merge_requests?scope=all&state=all&per_page=100&order_by=created_at&sort=asc`)) {
        yield page.map(m => toIssue(m, last + m.iid, {
          head: m.source_project_id === m.target_project_id ? m.source_branch : `${m.author?.username ?? 'fork'}:${m.source_branch}`,
          base: m.target_branch,
          baseSha: null,
          mergeSha: m.merged_at ? m.merge_commit_sha ?? m.squash_commit_sha ?? null : null,
          mergedAt: forgeTime(m.merged_at),
          mergedBy: person(m.merge_user ?? m.merged_by),
          draft: !!(m.draft ?? m.work_in_progress),
        }))
      }
    },

    async* comments(repo, issues) {
      for (const i of issues) {
        for await (const page of pages<GlNote>(source, `${project(repo)}/${i.pull ? 'merge_requests' : 'issues'}/${i.ref}/notes?per_page=100&sort=asc&order_by=created_at`)) {
          // System notes ("changed the description", "added 1 commit") are GitLab's timeline, not anyone's words; but for
          // approvals, which are nowhere else.
          const approval = (n: GlNote) => n.system && n.body === 'approved this merge request'
          yield page.filter(n => !n.system || approval(n)).map(n => {
            const p = n.position
            const comment = { number: i.number, ...approval(n) && { kind: 'approved' }, author: person(n.author), body: approval(n) ? '' : n.body, createdAt: forgeTime(n.created_at)!, updatedAt: forgeTime(n.updated_at) ?? forgeTime(n.created_at)! }
            if (!p || !(p.new_line || p.old_line))
              return comment
            const added = !!p.new_line
            return { ...comment, line: { path: added ? p.new_path : p.old_path, line: (added ? p.new_line : p.old_line)!, startLine: null, side: added ? 'additions' : 'deletions', commitSha: p.head_sha ?? null }, resolved: !!n.resolved }
          })
        }
      }
    },

    releases: async repo => (await collect(pages<GlRelease>(source, `${project(repo)}/releases?per_page=100`))).map(r => {
      // ponytail: GitLab's release files are links (often to somewhere else): kept as links in the notes, not downloaded.
      const links = r.assets?.links ?? []
      return {
        tag: r.tag_name,
        title: r.name || r.tag_name,
        body: [r.description ?? '', ...links.length ? ['', ...links.map(l => `- [${l.name}](${l.url})`)] : []].join('\n').trim(),
        draft: false,
        prerelease: !!r.upcoming_release,
        createdAt: forgeTime(r.released_at) ?? forgeTime(r.created_at)!,
        author: person(r.author),
        assets: [],
      }
    }),
  }
}

interface KovaRepo { owner: string, name: string, description: string, private: boolean, topics: string[] }
type KovaUser = Omit<ForgeUser, 'url'>

/** Another Kova: its tracker is one export (exports.ts), each kind of line asked for when its turn comes. */
function kova(source: Source): Forge {
  const api = apiBase(source)
  const person = (u?: KovaUser | null): ForgeUser | null => u ? { login: u.login, id: String(u.id), url: `${web(source)}/${u.login}` } : null
  const toRepo = (r: KovaRepo): RemoteRepo => ({
    fullName: `${r.owner}/${r.name}`,
    name: r.name,
    description: r.description,
    private: r.private,
    cloneUrl: `${web(source)}/${r.owner}/${r.name}.git`,
    wiki: true,
    topics: topics(r.topics),
  })

  /** The export's lines of one kind, as they come. */
  async function* lines<T>(repo: string, only: string): AsyncGenerator<T[]> {
    const res = await request(source, `${api}/repos/${repo}/export?only=${only}`, 3600_000)
    const decoder = new TextDecoder()
    let rest = ''
    for await (const chunk of res.body! as unknown as AsyncIterable<Uint8Array>) {
      const whole = (rest + decoder.decode(chunk, { stream: true })).split('\n')
      rest = whole.pop()!
      const page = whole.map(line => JSON.parse(line) as T & { type: string }).filter(line => line.type === only)
      if (page.length)
        yield page
    }
  }
  const times = (x: { createdAt: string, updatedAt: string }) => ({ createdAt: forgeTime(x.createdAt)!, updatedAt: forgeTime(x.updatedAt) ?? forgeTime(x.createdAt)! })

  return {
    pullRefs: 'refs/pull/*/head',
    me: async () => {
      const { id, name } = await get<{ id: number, name: string }>(source, `${api}/me`)
      return { id: String(id), login: name, url: `${web(source)}/${name}` }
    },
    repos: async () => {
      const found: KovaRepo[] = []
      for (let page = 1, more = true; more; page++) {
        const list = await get<KovaRepo[]>(source, `${api}/repos?mine&sort=name&page=${page}`)
        found.push(...list)
        more = list.length === 200
      }
      return found.map(toRepo)
    },
    repo: async repo => toRepo(await get<KovaRepo>(source, `${api}/repos/${repo}`)),
    labels: async repo => (await collect(lines<RemoteLabel>(repo, 'label'))).map(l => ({ name: l.name, color: labelColor(l.color), description: l.description, removeOnClose: !!l.removeOnClose })),
    milestones: async repo => (await collect(lines<RemoteMilestone>(repo, 'milestone'))).map(m => ({ ...m, closedAt: forgeTime(m.closedAt) })),
    columns: repo => collect(lines<RemoteColumn>(repo, 'column')),

    async* issues(repo) {
      for await (const page of lines<RemoteIssue>(repo, 'issue')) {
        yield page.map(i => ({
          ...i,
          ...times(i),
          ref: i.number,
          author: person(i.author),
          assignees: i.assignees.map(person).filter(p => !!p),
          closedAt: forgeTime(i.closedAt),
          dueOn: forgeDay(i.dueOn),
          pull: i.pull && { ...i.pull, mergedAt: forgeTime(i.pull.mergedAt), mergedBy: person(i.pull.mergedBy) },
        }))
      }
    },

    async* comments(repo) {
      for await (const page of lines<RemoteComment>(repo, 'comment'))
        yield page.map(c => ({ ...c, ...times(c), author: person(c.author) }))
    },

    async* time(repo) {
      for await (const page of lines<RemoteTime>(repo, 'time'))
        yield page.map(e => ({ ...e, startedAt: forgeTime(e.startedAt)!, user: person(e.user) }))
    },

    releases: async repo => (await collect(lines<RemoteRelease>(repo, 'release'))).map(r => ({
      ...r,
      createdAt: forgeTime(r.createdAt)!,
      author: person(r.author),
      assets: r.assets.map(a => ({ name: a.name, size: a.size, url: `${web(source)}/${repo}/releases/download/${`${r.tag}/${a.name}`.split('/').map(encodeURIComponent).join('/')}`, accept: '*/*' })),
    })),
  }
}
