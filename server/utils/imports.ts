import type { ReadableStream } from 'node:stream/web'
import type { SessionUser } from '#shared/types/site'
import type { ForgeUser, IssueKey, RemoteAsset, RemotePull, Source } from './forges'
import { randomBytes } from 'node:crypto'
import { createWriteStream } from 'node:fs'
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { Readable, Transform } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { z } from 'zod'

// Migrations: repos from GitHub, GitLab, Gitea (Forgejo) or another Kova with what they had there, each to a repo here, in the
// background one after another. Nothing in them goes through events.ts: history coming over isn't news, so no feed,
// notifications or webhooks; nor through refMoved (a clone, as New repository → Import).

/** Where from: the server and a token there, as the migration endpoints take them. */
export const importSource = z.object({
  service: z.enum(['github', 'gitlab', 'gitea', 'kova']),
  url: z.url({ protocol: /^https?$/ }).transform(u => u.replace(/\/+$/, '')),
  token: z.string().trim().min(1).max(1000),
})

export interface ImportOptions {
  /** Issues and pull requests, with their comments, labels and milestones. */
  issues: boolean
  /** Releases with their files. */
  releases: boolean
  wiki: boolean
}

/** Throws unless the user may reach this server: only admins reach this machine or its network. */
export async function assertReachable(user: Pick<SessionUser, 'isAdmin'>, url: string) {
  const { hostname } = new URL(url)
  if (!user.isAdmin && !await isPublicHost(hostname))
    throw createError({ statusCode: 400, message: t('{hostname} isn\'t on the internet: only admins import from this network', { hostname }) })
}

// Each import's server and token while it waits or runs: in memory only, never in the database, so a restart fails
// the ones it cut off (server/plugins/imports.ts).
const sources = new Map<number, Source>()
let draining = false

/** Queues a migration for each repo (owner/name there) to the same name under `owner`, and starts them. Their ids. */
export function queueImports(user: SessionUser, owner: { id: number }, source: Source, repos: string[], options: ImportOptions) {
  const ids = transaction(() => repos.map(full => insert(
    'INSERT INTO imports (user_id, owner_id, name, service, url, source, options) VALUES (?, ?, ?, ?, ?, ?, ?)',
    user.id,
    owner.id,
    full.split('/').at(-1)!,
    source.service,
    source.url,
    full,
    JSON.stringify(options),
  )))
  for (const id of ids)
    sources.set(id, source)
  drain().catch(error => console.error(`[imports] ${error.message}`))
  return ids
}

interface ImportRow { id: number, userId: number, ownerId: number, name: string, source: string, options: string, locale: string | null }

// ponytail: one import at a time per worker (server/cluster.mjs), so they don't fight over the network, disk and the
// other forge's rate limit; a small pool if the wait grows long. A worker runs only the ones it holds the token for.
async function drain() {
  if (draining)
    return
  draining = true
  try {
    while (true) {
      const job = one<ImportRow>(
        `SELECT id, user_id AS userId, owner_id AS ownerId, name, source, options, (SELECT locale FROM users WHERE id = user_id) AS locale FROM imports
         WHERE status = 'queued' AND id IN (SELECT value FROM json_each(?)) ORDER BY id LIMIT 1`,
        JSON.stringify([...sources.keys()]),
      )
      if (!job)
        break
      run('UPDATE imports SET status = \'running\' WHERE id = ?', job.id)
      // What it writes (steps, warnings, errors) is read by the one who started it.
      const error = await withLocale(job.locale, () => runImport(job)).then(() => null, (e: Error) => e.message || String(e))
      sources.delete(job.id)
      run('UPDATE imports SET status = ?, error = ?, finished_at = ? WHERE id = ?', error ? 'failed' : 'done', error, now(), job.id)
    }
  }
  finally {
    draining = false
  }
}

const SHA = /^[0-9a-f]{40}(?:[0-9a-f]{24})?$/
// What another Kova's timeline says besides words, which this one shows the same way. An issue's move isn't: where it
// went or came from isn't here.
const EVENTS = new Set(['closed', 'reopened', 'merged', 'base', 'locked', 'unlocked', 'due', 'dismissed'])
const VERDICTS = new Set(['approved', 'changes_requested'])

async function runImport(job: ImportRow) {
  const source = sources.get(job.id)
  if (!source)
    throw new Error(t('The server restarted: start this one again'))
  const options = JSON.parse(job.options) as ImportOptions
  const step = (text: string) => run('UPDATE imports SET step = ? WHERE id = ?', text, job.id)
  const warn = (text: string) => run('UPDATE imports SET warnings = warnings || ? WHERE id = ?', `${text}\n`, job.id)
  const user = one<{ id: number, name: string, isAdmin: number }>('SELECT id, name, is_admin AS isAdmin FROM users WHERE id = ? AND disabled_at IS NULL', job.userId)
  if (!user)
    throw new Error(t('Your account is gone'))
  const me = { id: user.id, isAdmin: !!user.isAdmin }
  source.internal = me.isAdmin
  await assertReachable(me, source.url)

  step(t('Reading the repository'))
  const forge = openForge(source)
  const login = await forge.me()
  const info = await forge.repo(job.source)
  const owner = one<{ name: string }>('SELECT name FROM users WHERE id = ?', job.ownerId)
  const target = creatableOwner(me, owner?.name ?? '')
  const name = repoName.safeParse(job.name)
  const dir = name.success ? repoDir(useRuntimeConfig().dataDir, target.name, job.name) : undefined
  if (!dir)
    throw new Error(t('"{name}" can\'t be a repository\'s name here', { name: job.name }))
  if (findRepo(target.name, job.name))
    throw new Error(t('{repo} exists here already', { repo: `${target.name}/${job.name}` }))
  assertRepoName(target, job.name)
  const cloneUrl = new URL(info.cloneUrl)
  if (!/^https?:$/.test(cloneUrl.protocol))
    throw new Error(t('{host} isn\'t on the internet', { host: cloneUrl.hostname }))
  const remote = { auth: { username: login.login, password: source.token }, internal: me.isAdmin }

  step(t('Copying the code'))
  const { id: repoId } = await makeRepo(me, target, { name: job.name, description: info.description.slice(0, 500), private: info.private }, async temp => {
    await cloneBare(info.cloneUrl, temp, { ...remote, timeout: 3600_000 })
    // Pull requests' heads (forks' ones too, and deleted branches'), each to refs/pull/<its number here>/head below.
    if (options.issues)
      await fetchRefs(temp, info.cloneUrl, [`+${forge.pullRefs}:refs/import/*`], remote).catch((e: Error) => warn(t('Pull requests\' commits: {error}', { error: e.message })))
  })
  audit(undefined, 'repo.created', { type: 'repo', id: repoId, name: `${target.name}/${job.name}` }, { private: info.private, import: info.cloneUrl }, { id: user.id, name: user.name })
  run('UPDATE repos SET pushed_at = ?, topics = ? WHERE id = ?', now(), info.topics.join(' '), repoId)
  await refreshSchedules(repoId, dir).catch(() => {})
  run('UPDATE imports SET repo_id = ? WHERE id = ?', repoId, job.id)
  housekeepSoon(dir)
  const done = ['the code']

  // Their people as people here: the token's owner is the one importing; others through the account they sign in
  // with (Settings → Security). Anyone else's words keep their name in a line on top, and no author here.
  // ponytail: no other matching (same username or email): a name isn't proof it's the same person.
  // How oauth.ts keys them: 'github' (github.com's), or an OpenID issuer such as a GitLab or Gitea, without its last /.
  const provider = source.service === 'github' && new URL(source.url).hostname === 'github.com' ? 'github' : source.url
  const people = new Map<string, number | null>()
  const local = (p: ForgeUser | null) => {
    if (!p)
      return null
    if (!people.has(p.id))
      people.set(p.id, p.id === login.id ? me.id : one<{ id: number }>('SELECT user_id AS id FROM user_identities WHERE provider = ? AND subject = ?', provider, p.id)?.id ?? null)
    return people.get(p.id)!
  }
  // Pictures in another Kova's text are on its own disk: brought over below, under the names they have.
  const pictures = new Map<string, string>()
  const bring = (body: string) => source.service !== 'kova'
    ? body
    : body.replace(PICTURE, (_, path: string, file: string) => {
        pictures.set(file, path)
        return `/${target.name}/${job.name}/uploads/${file}`
      })
  const mentions = (body: string) => linkMentions(bring(body), source.url)
  const by = (p: ForgeUser | null, body: string) => p && !local(p) ? `*Originally by [${p.login}](${p.url}) on ${new URL(source.url).host}*\n\n${mentions(body)}` : mentions(body)

  if (options.wiki && info.wiki) {
    step(t('Wiki'))
    const wiki = wikiDir({ owner: target.name, name: job.name })
    // A wiki no one wrote in has no repo there: nothing to say then.
    if (await cloneBare(info.cloneUrl.replace(/(?:\.git)?$/, '.wiki.git'), wiki, remote).then(() => true, () => false)) {
      // Wikis here are on main; GitHub's are on master.
      const head = (await git(wiki, ['symbolic-ref', 'HEAD']).catch(() => '')).trim()
      if (head && head !== WIKI_REF)
        await git(wiki, ['branch', '-m', '--end-of-options', head.slice('refs/heads/'.length), 'main']).catch((e: Error) => warn(t('Wiki: {error}', { error: e.message })))
      done.push(t('the wiki'))
    }
    else {
      await rm(wiki, { recursive: true, force: true })
    }
  }

  if (options.issues) {
    step(t('Labels and milestones'))
    for (const l of await forge.labels(job.source))
      run('INSERT INTO labels (repo_id, name, color, description, remove_on_close) VALUES (?, ?, ?, ?, ?) ON CONFLICT (repo_id, name) DO NOTHING', repoId, l.name.slice(0, 50), l.color, l.description.slice(0, 200), Number(!!l.removeOnClose))
    const labelIds = new Map(all<{ id: number, name: string }>('SELECT id, name FROM labels WHERE repo_id = ?', repoId).map(l => [l.name.toLowerCase(), l.id]))
    const milestoneIds = new Map<string, number>()
    for (const m of await forge.milestones(job.source))
      milestoneIds.set(m.title, insert('INSERT INTO milestones (repo_id, title, description, due_on, closed_at) VALUES (?, ?, ?, ?, ?)', repoId, m.title, m.description, m.dueOn, m.closedAt))
    const columnIds = new Map<string, number>()
    for (const [position, c] of (await forge.columns?.(job.source) ?? []).entries())
      columnIds.set(c.name, insert('INSERT INTO board_columns (repo_id, name, position) VALUES (?, ?, ?)', repoId, c.name, position))

    const heads = new Map((await git(dir, ['for-each-ref', '--format=%(refname:lstrip=2) %(objectname)', 'refs/import/'])).trim().split('\n').filter(Boolean).map(l => l.split(' ') as [string, string]))
    const keys: IssueKey[] = []
    let pulls = 0
    let pins = 0
    for await (const page of forge.issues(job.source)) {
      // git first (a spawn each), then the page's rows in one transaction.
      const merges = new Map<number, string | null>()
      const refs: string[] = []
      for (const i of page) {
        const head = heads.get(String(i.ref))
        if (!i.pull || !head)
          continue
        refs.push(`update refs/pull/${i.number}/head ${head}\n`)
        if (i.pull.mergedAt)
          merges.set(i.number, await mergeBase(dir, head, i.pull))
      }
      if (refs.length)
        await git(dir, ['update-ref', '--stdin'], { input: refs.join('') })
      transaction(() => {
        for (const i of page) {
          const id = insert(
            `INSERT INTO issues (repo_id, number, title, body, author_id, milestone_id, column_id, position, estimate_minutes, due_on, confidential, pinned_at, locked_at, closed_at, created_at, updated_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            repoId,
            i.number,
            i.title.slice(0, 250) || t('Untitled'),
            by(i.author, i.body),
            local(i.author),
            i.milestone ? milestoneIds.get(i.milestone) ?? null : null,
            i.column ? columnIds.get(i.column) ?? null : null,
            // Newest at the top of the board, as new ones go.
            i.position ?? -Date.parse(i.createdAt) / 1000,
            i.estimateMinutes ?? null,
            i.pull ? null : i.dueOn ?? null,
            Number(i.confidential),
            i.pinned && !i.pull && pins++ < MAX_PINS ? i.updatedAt : null,
            i.locked ? i.updatedAt : null,
            i.closedAt,
            i.createdAt,
            i.updatedAt,
          )
          for (const label of new Set(i.labels.map(l => labelIds.get(l.toLowerCase())).filter(l => l !== undefined)))
            run('INSERT INTO issue_labels (issue_id, label_id) VALUES (?, ?)', id, label)
          for (const person of new Set(i.assignees.map(local).filter(p => p !== null)))
            run('INSERT INTO issue_assignees (issue_id, user_id) VALUES (?, ?)', id, person)
          if (i.pull) {
            const merged = !!i.pull.mergedAt
            const mergeSha = merged && i.pull.mergeSha && SHA.test(i.pull.mergeSha) ? i.pull.mergeSha : null
            run(
              'INSERT INTO pull_requests (issue_id, head, base, draft, head_sha, merge_base, merge_sha, merged_at, merged_by) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
              id,
              i.pull.head,
              i.pull.base,
              Number(i.pull.draft),
              merged ? heads.get(String(i.ref)) ?? null : null,
              merges.get(i.number) ?? null,
              mergeSha,
              i.pull.mergedAt,
              local(i.pull.mergedBy),
            )
            pulls++
          }
          keys.push({ number: i.number, ref: i.ref, pull: !!i.pull })
        }
      })
      step(t('Issues and pull requests: {count}', { count: keys.length }))
    }
    if (heads.size)
      await git(dir, ['update-ref', '--stdin'], { input: [...heads.keys()].map(ref => `delete refs/import/${ref}\n`).join('') })
    if (keys.length - pulls)
      done.push(t('{count} issue | {count} issues', { count: keys.length - pulls }))
    if (pulls)
      done.push(t('{count} pull request | {count} pull requests', { count: pulls }))

    const issueRows = all<{ id: number, number: number, open: number }>('SELECT id, number, closed_at IS NULL AS open FROM issues WHERE repo_id = ?', repoId)
    const issueIds = new Map(issueRows.map(r => [r.number, r.id]))
    const open = new Set(issueRows.filter(r => r.open).map(r => r.id))
    let comments = 0
    const orphans = new Set<number>()
    for await (const page of forge.comments(job.source, keys)) {
      transaction(() => {
        for (const c of page) {
          const issueId = issueIds.get(c.number)
          if (!issueId) {
            orphans.add(c.number)
            continue
          }
          const line = c.line
          const event = c.kind !== undefined && EVENTS.has(c.kind)
          if (c.kind && c.kind !== 'comment' && !event && !VERDICTS.has(c.kind))
            continue
          const commitSha = line?.commitSha && SHA.test(line.commitSha) ? line.commitSha : null
          run(
            `INSERT INTO comments (issue_id, author_id, kind, stale, body, created_at, updated_at, path, line, side, commit_sha, start_line) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            issueId,
            local(c.author),
            c.kind ?? 'comment',
            // An approval given there is history: nothing still open merges here by it.
            Number(c.kind === 'approved' && open.has(issueId)),
            // An event's text is data (the branches of a new base), not anyone's words.
            event ? c.body : by(c.author, c.body),
            c.createdAt,
            c.updatedAt,
            line?.path ?? null,
            line?.line ?? null,
            line?.side ?? null,
            commitSha,
            line?.startLine && line.startLine < line.line ? line.startLine : null,
          )
          if (line && c.resolved)
            run('INSERT INTO resolved_threads (issue_id, path, side, line, commit_sha) VALUES (?, ?, ?, ?, ?) ON CONFLICT DO NOTHING', issueId, line.path, line.side, line.line, commitSha ?? '')
          comments += event ? 0 : 1
        }
      })
      step(t('Comments: {count}', { count: comments }))
    }
    if (comments)
      done.push(t('{count} comment | {count} comments', { count: comments }))
    // GitHub hides some issues from its lists (a spam-flagged author's) but not their comments.
    if (orphans.size)
      warn(t('Comments on {issues}: the source didn\'t list that issue | Comments on {issues}: the source didn\'t list those issues', { issues: [...orphans].map(n => `#${n}`).join(', '), count: orphans.size }))

    // Time is someone's: what people without an account here tracked has no place to go.
    const lost = new Map<string, number>()
    for await (const page of forge.time?.(job.source) ?? []) {
      transaction(() => {
        for (const e of page) {
          const [issueId, userId] = [issueIds.get(e.number), local(e.user)]
          if (issueId && userId)
            run('INSERT INTO time_entries (issue_id, user_id, started_at, seconds, note) VALUES (?, ?, ?, ?, ?)', issueId, userId, e.startedAt, e.seconds, e.note)
          else if (e.user)
            lost.set(e.user.login, (lost.get(e.user.login) ?? 0) + e.seconds)
        }
      })
    }
    for (const [name, seconds] of lost)
      warn(t('{hours} h tracked by {name}, who has no account here', { hours: (seconds / 3600).toFixed(1), name }))
  }

  if (options.releases) {
    step(t('Releases'))
    const tags = new Set((await listRefs(dir)).filter(r => r.kind === 'tag').map(r => r.name))
    let releases = 0
    for (const r of await forge.releases(job.source)) {
      // A release here is a tag's: a draft there may have none yet.
      if (!tags.has(r.tag)) {
        if (!r.draft)
          warn(t('Release {title}: its tag {tag} isn\'t in the repository', { title: r.title, tag: r.tag }))
        continue
      }
      const id = insert(
        'INSERT INTO releases (repo_id, tag, title, body, draft, prerelease, author_id, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
        repoId,
        r.tag,
        r.title.slice(0, 200),
        mentions(r.body),
        Number(r.draft),
        Number(r.prerelease),
        local(r.author),
        r.createdAt,
      )
      releases++
      for (const asset of r.assets) {
        step(`${t('Releases')}: ${r.tag}/${asset.name}`)
        await saveAsset(source, repoId, id, asset).catch((e: Error) => warn(`${r.tag}/${asset.name}: ${e.message}`))
      }
    }
    if (releases)
      done.push(t('{count} release | {count} releases', { count: releases }))
  }
  if (pictures.size) {
    step(t('Pictures'))
    let missing = 0
    for (const [file, path] of pictures)
      await savePicture(source, repoId, file, path).catch(() => missing++)
    if (missing)
      warn(t('{count} picture couldn\'t be fetched | {count} pictures couldn\'t be fetched', { count: missing }))
  }
  // Last: they may be many times everything else's size.
  step(t('Git LFS files'))
  await copyLfs(dir, info.cloneUrl, { ...remote, timeout: 3600_000 }).then(gone => gone && warn(lfsGone(gone)), (e: Error) => warn(e.message))
  step(t('Brought {what}', { what: listOf(done) }))
}

/**
 * Where a merged pull request's branch left its base, worked out from the base it was compared against there, the
 * base before its merge, or the base now. One that holds the head already (a fast-forward merge) says nothing.
 */
async function mergeBase(dir: string, head: string, pull: RemotePull) {
  const from = [pull.baseSha && SHA.test(pull.baseSha) && pull.baseSha, pull.mergeSha && SHA.test(pull.mergeSha) && `${pull.mergeSha}^1`, `refs/heads/${pull.base}`]
  for (const commit of from.filter((c): c is string => !!c)) {
    const found = (await git(dir, ['merge-base', '--end-of-options', commit, head]).catch(() => '')).trim()
    if (found && found !== head)
      return found
  }
  return null
}

/** A file from there to a new one of ours, `max` bytes at most: its size and where it is, for the caller to move. */
async function download(source: Source, repoId: number, asset: RemoteAsset, max: number, tooBig: string) {
  const res = await downloadAsset(source, asset)
  const temp = join(uploadsDir(repoId), 'releases', `0.${randomBytes(8).toString('hex')}`)
  await mkdir(dirname(temp), { recursive: true })
  let size = 0
  const limit = new Transform({
    transform(chunk: Uint8Array, _, next) {
      size += chunk.length
      next(size > max ? new Error(tooBig) : null, chunk)
    },
  })
  try {
    await pipeline(Readable.fromWeb(res.body as ReadableStream), limit, createWriteStream(temp))
  }
  catch (error) {
    await rm(temp, { force: true })
    throw error
  }
  return { temp, size }
}

/** A release's file from there, streamed to disk as an upload is (assets.put.ts). */
async function saveAsset(source: Source, repoId: number, releaseId: number, asset: RemoteAsset) {
  if (!ASSET_NAME.test(asset.name))
    throw new Error(t('Not a name a file can have here'))
  const tooBig = t('A file can be 2 GB at most')
  if (asset.size > MAX_ASSET_BYTES)
    throw new Error(tooBig)
  const { temp, size } = await download(source, repoId, asset, MAX_ASSET_BYTES, tooBig)
  try {
    const id = insert('INSERT INTO release_assets (release_id, name, size) VALUES (?, ?, ?)', releaseId, asset.name, size)
    await rename(temp, assetPath(repoId, id))
  }
  catch (error) {
    await rm(temp, { force: true })
    throw error
  }
}

/** A picture or video another Kova's text shows, at `path` there, as uploads.post.ts keeps one. */
async function savePicture(source: Source, repoId: number, name: string, path: string) {
  const type = UPLOAD_TYPES[name.slice(name.lastIndexOf('.') + 1)]
  if (!type)
    throw new Error(t('A PNG, JPEG, GIF or WebP picture or an MP4, MOV or WebM video, please'))
  const { temp } = await download(source, repoId, { name, size: 0, url: `${source.url}/${path}`, accept: `${type.split('/')[0]}/*` }, uploadMax(type) * 1024 ** 2, uploadTooBig(type))
  try {
    await writeFile(join(uploadsDir(repoId), name), stripMetadata(await readFile(temp), type))
  }
  finally {
    await rm(temp, { force: true })
  }
}
