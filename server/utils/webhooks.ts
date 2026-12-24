import type { SessionUser } from '#shared/types/site'
import type { RepoRow } from './repo'
import { createHmac, randomUUID } from 'node:crypto'

// Webhooks: events POSTed as GitHub sends them (same JSON shape for the fields most tools read, same headers and
// signature), with Gitea's headers too, so Woodpecker, Drone, Jenkins and chat bots work unchanged. Each delivery is
// logged (the last 50 per hook) and can be sent again.

export const HOOK_EVENTS = ['push', 'issues', 'issue_comment', 'pull_request', 'release', 'workflow_run'] as const
export const HOOK_FORMATS = ['github', 'slack', 'discord'] as const
export type HookEvent = typeof HOOK_EVENTS[number] | 'ping'
export interface HookRow { id: number, url: string, secret: string, events: string, format: typeof HOOK_FORMATS[number], internal: number }

// Without NUXT_BASE_URL, the address an admin last opened the site at, kept across restarts. Only an admin's request
// counts: anyone can send any Host header, and a password-reset email must not link to their site. Read each time,
// not kept: another worker (server/cluster.mjs) may have saved a new one.
const savedOrigin = () => one<{ value: string }>('SELECT value FROM settings WHERE key = \'origin\'')?.value ?? ''
export function rememberOrigin(o: string) {
  if (o !== savedOrigin())
    run('INSERT INTO settings (key, value) VALUES (\'origin\', ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value', o)
}
/** The site's address for links that leave the site (webhooks, email): NUXT_BASE_URL, else the one an admin uses. */
export const siteUrl = () => String(useRuntimeConfig().baseUrl || savedOrigin() || 'http://localhost:3000').replace(/\/$/, '')

/**
 * Sends an event to the repo's active webhooks that want it, in the background: never waits, never throws. `chat`
 * false: not to Slack and Discord, where a whole channel reads along (a confidential issue) or it's only noise. A
 * payload that asks git is a function: most repos have no webhook to make it for.
 */
export async function emitHook(repo: RepoRow, event: HookEvent, payload: object | (() => Promise<object>), senderId: number | null, { chat = true } = {}) {
  const hooks = all<HookRow>('SELECT id, url, secret, events, format, internal FROM webhooks WHERE repo_id = ? AND active = 1', repo.id)
    .filter(h => (chat || h.format === 'github') && (event === 'ping' || h.events.split(' ').includes(event)))
  if (!hooks.length)
    return
  try {
    const full = await fullPayload(repo, typeof payload === 'function' ? await payload() : payload, senderId)
    const json = JSON.stringify(full)
    await Promise.all(hooks.map(h => deliver(h, event, h.format === 'github' ? json : chatBody(h.format, event, full))))
  }
  catch (error) {
    console.warn(`[webhooks] ${repo.owner}/${repo.name} ${event}: ${(error as Error).message}`)
  }
}

/**
 * A webhook's URL, checked: only admins may point one at this machine or its network (a CI next door); for everyone
 * else such a URL could read what the network hides. Checked again at each delivery, as the name may change
 * (`internal` on the hook).
 */
export async function hookUrl(user: Pick<SessionUser, 'isAdmin'>, input: string) {
  const url = new URL(input)
  if (!user.isAdmin && !await isPublicHost(url.hostname))
    throw createError({ statusCode: 400, message: t('{hostname} isn\'t on the internet: only admins add webhooks to this network', { hostname: url.hostname }) })
  return url
}

/** The start of an answer's text: the rest, however much there is, isn't read. */
async function firstText(answer: Response, length: number) {
  let text = ''
  // Leaving the loop cancels the rest.
  for await (const chunk of answer.body?.pipeThrough(new TextDecoderStream()) ?? []) {
    text += chunk
    if (text.length >= length)
      break
  }
  return text.slice(0, length)
}

/** POSTs one payload to one hook and logs it. Redirects aren't followed (they could point inside the network). */
export async function deliver(hook: HookRow, event: string, body: string) {
  const guid = randomUUID()
  const started = Date.now()
  const signature = hook.secret ? createHmac('sha256', hook.secret).update(body).digest('hex') : ''
  let status: number | null = null
  let response = ''
  try {
    const answer = await outbound(hook.url, {
      method: 'POST',
      body,
      internal: !!hook.internal,
      signal: AbortSignal.timeout(10_000),
      headers: {
        'Content-Type': 'application/json',
        'User-Agent': 'Kova-Hookshot',
        'X-GitHub-Event': event,
        'X-GitHub-Delivery': guid,
        'X-Gitea-Event': event,
        'X-Gitea-Delivery': guid,
        ...(signature && { 'X-Hub-Signature-256': `sha256=${signature}`, 'X-Gitea-Signature': signature }),
      },
    })
    status = answer.status
    response = await firstText(answer, 2000)
  }
  catch (error) {
    response = (error as Error).cause instanceof Error ? ((error as Error).cause as Error).message : (error as Error).message
  }
  transaction(() => {
    run('INSERT INTO webhook_deliveries (webhook_id, guid, event, payload, status, response, duration_ms) VALUES (?, ?, ?, ?, ?, ?, ?)', hook.id, guid, event, body, status, response, Date.now() - started)
    run('DELETE FROM webhook_deliveries WHERE webhook_id = ? AND id NOT IN (SELECT id FROM webhook_deliveries WHERE webhook_id = ? ORDER BY id DESC LIMIT 50)', hook.id, hook.id)
  })
  return { status, response }
}

async function repoPayload(repo: RepoRow) {
  const url = `${siteUrl()}/${repo.owner}/${repo.name}`
  const dir = repoDir(useRuntimeConfig().dataDir, repo.owner, repo.name)
  const defaultBranchName = dir ? await defaultBranch(dir, await listRefs(dir)).catch(() => 'main') : 'main'
  return {
    id: repo.id,
    name: repo.name,
    full_name: `${repo.owner}/${repo.name}`,
    description: repo.description,
    private: !!repo.private,
    owner: userPayload(repo.ownerId),
    html_url: url,
    clone_url: `${url}.git`,
    default_branch: defaultBranchName,
  }
}

function userPayload(id: number | null) {
  const user = id === null ? undefined : one<{ id: number, name: string, fullName: string }>('SELECT id, name, full_name AS fullName FROM users WHERE id = ?', id)
  return user ? { id: user.id, login: user.name, full_name: user.fullName, html_url: `${siteUrl()}/${user.name}` } : { id: 0, login: 'ghost' }
}

/** A payload with the repository and sender every one of GitHub's carries; CI runs get it as github.event too. */
export async function fullPayload(repo: RepoRow, payload: object, senderId: number | null) {
  return { ...payload, repository: await repoPayload(repo), sender: userPayload(senderId) }
}

/** An issue or pull request as GitHub's payloads have it; `pull` when it is one. */
function issuePayload(repo: RepoRow, issueId: number) {
  const i = one<{ id: number, number: number, title: string, body: string, closedAt: string | null, createdAt: string, updatedAt: string, authorId: number | null, confidential: number }>(
    'SELECT id, number, title, body, confidential, closed_at AS closedAt, created_at AS createdAt, updated_at AS updatedAt, author_id AS authorId FROM issues WHERE id = ?',
    issueId,
  )!
  const pull = findPull(issueId)
  const labels = all<{ id: number, name: string, color: string }>('SELECT l.id, l.name, l.color FROM labels l JOIN issue_labels il ON il.label_id = l.id WHERE il.issue_id = ?', issueId)
  const issue = {
    id: i.id,
    number: i.number,
    title: i.title,
    body: i.body,
    state: i.closedAt ? 'closed' : 'open',
    user: userPayload(i.authorId),
    labels: labels.map(l => ({ ...l, color: l.color.replace('#', '') })),
    html_url: `${siteUrl()}/${repo.owner}/${repo.name}/${pull ? 'pull' : 'issues'}/${i.number}`,
    created_at: i.createdAt,
    updated_at: i.updatedAt,
    closed_at: i.closedAt,
  }
  return { issue, pull, confidential: !!i.confidential }
}

/** issues or pull_request: opened, closed (merged says if it went in), reopened. */
export function issueHook(repo: RepoRow, issueId: number, action: 'opened' | 'closed' | 'reopened', senderId: number | null) {
  const { issue, pull, confidential } = issuePayload(repo, issueId)
  if (!pull)
    return emitHook(repo, 'issues', { action, issue }, senderId, { chat: !confidential })
  return emitHook(repo, 'pull_request', () => pullBody(repo, issueId, action), senderId)
}

/** pull_request, synchronize: its branch moved from `before` to `after`. */
export function pullMovedHook(repo: RepoRow, issueId: number, before: string, after: string, senderId: number | null) {
  // A chat hears of the push itself.
  return emitHook(repo, 'pull_request', async () => ({ ...await pullBody(repo, issueId, 'synchronize'), before, after }), senderId, { chat: false })
}

/** pull_request's payload: opened, closed, reopened, synchronize (its branch moved). */
export async function pullBody(repo: RepoRow, issueId: number, action: string) {
  const { issue, pull } = issuePayload(repo, issueId)
  if (!pull)
    throw new Error('Not a pull request')
  const dir = repoDir(useRuntimeConfig().dataDir, repo.owner, repo.name)!
  // A fork's branch is kept in refs/pull/<n>/head, and so is one that was deleted since.
  const kept = () => refSha(dir, `refs/pull/${issue.number}/head`)
  const [headSha, baseSha, here] = await Promise.all([
    pull.headSha ?? (pull.headOwner ? kept() : refSha(dir, `refs/heads/${pull.head}`).then(sha => sha ?? kept())),
    refSha(dir, `refs/heads/${pull.base}`),
    repoPayload(repo),
  ])
  const fork = pull.headRepoId ? repoById(pull.headRepoId) : undefined
  return {
    action,
    number: issue.number,
    pull_request: {
      ...issue,
      draft: !!pull.draft,
      merged: !!pull.mergedAt,
      merged_at: pull.mergedAt,
      merge_commit_sha: pull.mergeSha,
      head: { ref: pull.head, sha: headSha, label: `${pull.headOwner ?? repo.owner}:${pull.head}`, repo: pull.headOwner ? fork ? await repoPayload(fork) : null : here },
      base: { ref: pull.base, sha: baseSha, label: `${repo.owner}:${pull.base}`, repo: here },
    },
  }
}

/** issue_comment: created, on an issue or a pull request. */
export function commentHook(repo: RepoRow, issueId: number, commentId: number, senderId: number | null) {
  const { issue, confidential } = issuePayload(repo, issueId)
  const c = one<{ id: number, body: string, createdAt: string }>('SELECT id, body, created_at AS createdAt FROM comments WHERE id = ?', commentId)!
  return emitHook(repo, 'issue_comment', {
    action: 'created',
    issue,
    comment: { id: c.id, body: c.body, user: userPayload(senderId), created_at: c.createdAt, html_url: `${issue.html_url}#comment-${c.id}` },
  }, senderId, { chat: !confidential })
}

/** release: published (not a draft). */
export function releaseHook(repo: RepoRow, tag: string, senderId: number | null) {
  const r = one<{ id: number, title: string, body: string, prerelease: number, createdAt: string, authorId: number | null }>(
    'SELECT id, title, body, prerelease, created_at AS createdAt, author_id AS authorId FROM releases WHERE repo_id = ? AND tag = ?',
    repo.id,
    tag,
  )
  if (!r)
    return
  const url = `${siteUrl()}/${repo.owner}/${repo.name}`
  return emitHook(repo, 'release', {
    action: 'published',
    release: {
      id: r.id,
      tag_name: tag,
      name: r.title,
      body: r.body,
      draft: false,
      prerelease: !!r.prerelease,
      created_at: r.createdAt,
      published_at: now(),
      author: userPayload(r.authorId),
      html_url: `${url}/releases`,
    },
  }, senderId)
}

/** workflow_run: completed, a CI run and how it ended. A chat hears only of those that didn't go through. */
export function runHook(repo: RepoRow, wfRun: { number: number, name: string, workflow: string, event: string, ref: string, sha: string, title: string, status: string, actorId: number | null }) {
  return emitHook(repo, 'workflow_run', {
    action: 'completed',
    workflow_run: {
      name: wfRun.name,
      path: wfRun.workflow,
      run_number: wfRun.number,
      event: wfRun.event,
      status: 'completed',
      conclusion: wfRun.status,
      head_branch: wfRun.ref.replace(/^refs\/(?:heads|tags)\//, ''),
      head_sha: wfRun.sha,
      display_title: wfRun.title,
      actor: userPayload(wfRun.actorId),
      html_url: `${siteUrl()}/${repo.owner}/${repo.name}/actions/runs/${wfRun.number}`,
    },
  }, wfRun.actorId, { chat: wfRun.status === 'failure' })
}

/** push: one ref, with up to its 20 newest commits (oldest first, as GitHub lists them). */
export function pushHook(repo: RepoRow, ref: { old: string, sha: string, ref: string }, commits: { id: string, message: string, timestamp: string, author: { name: string, email: string } }[], senderId: number | null) {
  return emitHook(repo, 'push', pushBody(repo, ref, commits, senderId), senderId)
}

/** push's payload. */
export function pushBody(repo: RepoRow, ref: { old: string, sha: string, ref: string }, commits: { id: string, message: string, timestamp: string, author: { name: string, email: string } }[], senderId: number | null) {
  const zero = /^0+$/
  const url = `${siteUrl()}/${repo.owner}/${repo.name}`
  const list = commits.slice(0, 20).reverse().map(c => ({ ...c, url: `${url}/commit/${c.id}` }))
  const pusher = userPayload(senderId)
  return {
    ref: ref.ref,
    before: ref.old,
    after: ref.sha,
    created: zero.test(ref.old),
    deleted: zero.test(ref.sha),
    // A new ref has nothing to compare with: its commit. A deleted one: the repo.
    compare: zero.test(ref.old) ? `${url}/commit/${ref.sha}` : zero.test(ref.sha) ? url : `${url}/compare/${ref.old.slice(0, 12)}...${ref.sha.slice(0, 12)}`,
    commits: list,
    head_commit: list.at(-1) ?? null,
    pusher: { name: pusher.login, email: '' },
  }
}

/** GitHub's ping: sent when a hook is added, and by its "Send a ping" button. */
export function pingBody(hook: HookRow, repo: RepoRow) {
  const payload = { zen: 'Keep it light.', hook_id: hook.id, hook: { id: hook.id, type: 'Repository', events: hook.events.split(' '), active: true, config: { url: hook.url, content_type: 'json' } }, repository: { id: repo.id, full_name: `${repo.owner}/${repo.name}` } }
  return hook.format === 'github' ? JSON.stringify(payload) : chatBody(hook.format, 'ping', payload)
}
