import { z } from 'zod'

const body = z.object({
  /** The head and base the resolution was made on: if either moved since, nothing is committed. */
  headSha: z.string().regex(/^[0-9a-f]{40,64}$/),
  baseSha: z.string().regex(/^[0-9a-f]{40,64}$/),
  files: z.array(z.object({ path: z.string().min(1).max(1000), contents: z.string().max(10 * 1024 * 1024) })).min(1).max(200),
})

/**
 * Commits resolved conflicts: the base merged into the head branch, every conflicting file as given (no markers
 * left), one merge commit on the head branch by whoever resolved it. As GitHub does; the pull request then merges.
 */
export default defineEventHandler(async event => {
  const user = requireUser(event)
  const { pull, context, dir, repo, access } = await openPull(event, 'write')
  const input = await readValidatedBody(event, body.parse)
  const detail = await pullDetail(context)
  if (detail.headSha !== input.headSha || detail.baseSha !== input.baseSha)
    throw createError({ statusCode: 409, message: $t('{head} or {base} moved since: reload and resolve again', { head: pull.head, base: pull.base }) })
  if (pull.headOwner || !canPushTo(repo.id, access, pull.head))
    throw createError({ statusCode: 403, message: $t('{head} is protected: resolve the conflicts locally and push', { head: pull.head }) })
  const { marked, files, others } = await pullConflicts(dir, input.headSha, input.baseSha)
  if (!marked || others.length)
    throw createError({ statusCode: 400, message: others.length ? $t('Resolve {files} locally', { files: others.join(', ') }) : $t('Nothing to resolve') })
  const given = new Map(input.files.map(f => [f.path, f.contents]))
  const missing = files.find(f => !given.has(f.path))
  if (missing)
    throw createError({ statusCode: 400, message: $t('{path} isn\'t resolved yet', { path: missing.path }) })
  const marker = input.files.find(f => CONFLICT_MARKER.test(f.contents))
  if (marker)
    throw createError({ statusCode: 400, message: $t('{path} still has conflict markers', { path: marker.path }) })
  const me = { name: user.fullName || user.name, email: user.email }
  const message = `Merge branch '${pull.base}' into ${pull.head}` // i18n: a commit message, worded as git words it
  const sha = await commitFiles(dir, marked, files.map(f => ({ path: f.path, content: given.get(f.path)! })), message, me, undefined, [input.headSha, input.baseSha])
  await updateRef(dir, `refs/heads/${pull.head}`, sha, input.headSha).catch(() => {
    throw createError({ statusCode: 409, message: $t('{head} moved meanwhile: try again', { head: pull.head }) })
  })
  await refMoved(dir, repo, user.id, { old: input.headSha, sha, ref: `refs/heads/${pull.head}` }).catch(() => {})
  return { sha }
})
