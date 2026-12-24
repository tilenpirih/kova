import { z } from 'zod'

// One comment, or several to apply together.
const body = z.object({ comment: z.union([z.number().int(), z.array(z.number().int()).min(1).max(100)]) })

interface Suggestion { id: number, body: string, path: string | null, line: number | null, startLine: number | null, side: string | null, commitSha: string | null, author: string | null }

/**
 * Applies line comments' suggestions: their lines on the head branch become the suggested ones, in one commit by the
 * person applying them, and their threads are resolved. Only while the comments aren't outdated (the head is still the
 * one they are on), and if they may push to the head branch.
 */
export default defineEventHandler(async event => {
  const user = requireUser(event)
  const { issue, pull, context, dir, repo, access } = await openPull(event, 'write')
  const input = await readValidatedBody(event, body.parse)
  const ids = [...new Set([input.comment].flat())]
  // Not one that waits in someone's review: nobody else has seen it.
  const found = all<Suggestion>(
    `SELECT c.id, c.body, c.path, c.line, c.start_line AS startLine, c.side, c.commit_sha AS commitSha, u.name AS author
     FROM comments c LEFT JOIN users u ON u.id = c.author_id
     WHERE c.id IN (SELECT value FROM json_each(?)) AND c.issue_id = ? AND (c.pending = 0 OR c.author_id = ?) ORDER BY c.path, c.line`,
    JSON.stringify(ids),
    issue.id,
    user.id,
  )
  const edits = found.flatMap(c => {
    const lines = suggestionOf(c.body)
    return c.path && c.line && c.side === 'additions' && lines ? [{ ...c, path: c.path, first: c.startLine ?? c.line, last: c.line, lines }] : []
  })
  if (edits.length < ids.length)
    throw createError({ statusCode: 400, message: t('That comment suggests no change to a line') })
  const { headSha } = await pullDetail(context)
  if (pull.mergedAt || issue.closedAt || !headSha)
    throw createError({ statusCode: 409, message: t('The pull request is closed') })
  if (edits.some(e => e.commitSha !== headSha))
    throw createError({ statusCode: 409, message: t('Outdated: the branch has changed since this was suggested') })
  if (pull.headOwner)
    throw createError({ statusCode: 403, message: t('{head} is on a fork: its owner applies changes there', { head: headLabel(pull) }) })
  if (!canPushTo(repo.id, access, pull.head))
    throw createError({ statusCode: 403, message: t('{head} is protected', { head: pull.head }) })
  const changes = await Promise.all([...Map.groupBy(edits, e => e.path)].map(async ([path, inFile]) => {
    const old = await gitRaw(dir, ['cat-file', 'blob', `${headSha}:${path}`]).catch(() => null)
    if (old === null)
      throw createError({ statusCode: 404, message: t('{path} isn\'t on {head}', { path, head: pull.head }) })
    const content = editLines(old, inFile)
    if (content === 'gone')
      throw createError({ statusCode: 409, message: t('That line isn\'t there any more') })
    if (content === 'overlap')
      throw createError({ statusCode: 409, message: t('Two of them change the same line of {path}: apply one of those', { path }) })
    if (content === 'encoding')
      throw createError({ statusCode: 409, message: t('{path} isn\'t in UTF-8: change it in your editor, which knows its encoding', { path }) })
    return { path, content }
  }))
  const me = { name: user.fullName || user.name, email: user.email }
  const by = (e: { author: string | null }) => e.author ? ` from @${e.author}` : ''
  const at = (e: typeof edits[number]) => `${e.path}:${e.first === e.last ? e.last : `${e.first}-${e.last}`}`
  const message = edits.length === 1
    ? `Apply suggestion${by(edits[0]!)}\n\nOn ${at(edits[0]!)} in #${issue.number}.`
    : `Apply ${edits.length} suggestions\n\n${edits.map(e => `- ${at(e)}${by(e)}`).join('\n')}\n\nIn #${issue.number}.`
  const sha = await commitFiles(dir, headSha, changes, message, me)
  await updateRef(dir, `refs/heads/${pull.head}`, sha, headSha).catch(() => {
    throw createError({ statusCode: 409, message: t('{head} moved meanwhile: try again', { head: pull.head }) })
  })
  transaction(() => edits.forEach(e => resolveThread(issue.id, { path: e.path, side: 'additions', line: e.last, commitSha: headSha }, user.id)))
  await refMoved(dir, repo, user.id, { old: headSha, sha, ref: `refs/heads/${pull.head}` }).catch(() => {})
  return { sha }
})
