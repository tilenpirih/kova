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
    throw createError({ statusCode: 409, statusMessage: `${pull.head} or ${pull.base} moved since: reload and resolve again` })
  if (!canPushTo(repo.id, access, pull.head))
    throw createError({ statusCode: 403, statusMessage: `${pull.head} is protected: resolve the conflicts locally and push` })
  const { marked, files, others } = await pullConflicts(dir, input.headSha, input.baseSha)
  if (!marked || others.length)
    throw createError({ statusCode: 400, statusMessage: others.length ? `Resolve ${others.join(', ')} locally` : 'Nothing to resolve' })
  const given = new Map(input.files.map(f => [f.path, f.contents]))
  const missing = files.find(f => !given.has(f.path))
  if (missing)
    throw createError({ statusCode: 400, statusMessage: `${missing.path} isn't resolved yet` })
  const marker = input.files.find(f => CONFLICT_MARKER.test(f.contents))
  if (marker)
    throw createError({ statusCode: 400, statusMessage: `${marker.path} still has conflict markers` })
  const me = { name: user.fullName || user.name, email: user.email }
  const sha = await commitFiles(dir, marked, files.map(f => ({ path: f.path, content: given.get(f.path)! })), `Merge branch '${pull.base}' into ${pull.head}`, me, undefined, [input.headSha, input.baseSha])
  await updateRef(dir, `refs/heads/${pull.head}`, sha, input.headSha).catch(() => {
    throw createError({ statusCode: 409, statusMessage: `${pull.head} moved meanwhile: try again` })
  })
  await refMoved(dir, repo, user.id, { old: input.headSha, sha, ref: `refs/heads/${pull.head}` }).catch(() => {})
  return { sha }
})
