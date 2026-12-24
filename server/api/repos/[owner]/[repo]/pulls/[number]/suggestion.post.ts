import { z } from 'zod'

const body = z.object({ comment: z.number().int() })

/**
 * Applies a line comment's suggestion: its line on the head branch becomes the suggested lines, in one commit by the
 * person applying it. Only while the comment isn't outdated (the head is still the one it was made on), and if they
 * may push to the head branch.
 */
export default defineEventHandler(async event => {
  const user = requireUser(event)
  const { issue, pull, context, dir, repo, access } = await openPull(event, 'write')
  const input = await readValidatedBody(event, body.parse)
  const c = one<{ body: string, path: string | null, line: number | null, startLine: number | null, side: string | null, commitSha: string | null, author: string | null }>(
    `SELECT c.body, c.path, c.line, c.start_line AS startLine, c.side, c.commit_sha AS commitSha, u.name AS author FROM comments c LEFT JOIN users u ON u.id = c.author_id
     WHERE c.id = ? AND c.issue_id = ?`,
    input.comment,
    issue.id,
  )
  const lines = c && suggestionOf(c.body)
  if (!c || !c.path || !c.line || c.side !== 'additions' || !lines)
    throw createError({ statusCode: 400, message: t('That comment suggests no change to a line') })
  const detail = await pullDetail(context)
  if (pull.mergedAt || issue.closedAt || !detail.headSha)
    throw createError({ statusCode: 409, message: t('The pull request is closed') })
  if (c.commitSha !== detail.headSha)
    throw createError({ statusCode: 409, message: t('Outdated: the branch has changed since this was suggested') })
  if (pull.headOwner)
    throw createError({ statusCode: 403, message: t('{head} is on a fork: its owner applies changes there', { head: headLabel(pull) }) })
  if (!canPushTo(repo.id, access, pull.head))
    throw createError({ statusCode: 403, message: t('{head} is protected', { head: pull.head }) })
  const old = (await git(dir, ['cat-file', 'blob', `${detail.headSha}:${c.path}`]).catch(() => null))
  if (old === null)
    throw createError({ statusCode: 404, message: t('{path} isn\'t on {head}', { path: c.path, head: pull.head }) })
  const file = old.split('\n')
  if (c.line > file.length)
    throw createError({ statusCode: 409, message: t('That line isn\'t there any more') })
  // Its lines (one, or from startLine) become the suggested ones.
  const first = c.startLine ?? c.line
  // In the file's own line ends: a Windows file keeps its \r.
  const end = file[c.line - 1]!.endsWith('\r') ? '\r' : ''
  file.splice(first - 1, c.line - first + 1, ...lines.map(l => l + end))
  const me = { name: user.fullName || user.name, email: user.email }
  const message = `Apply suggestion${c.author ? ` from @${c.author}` : ''}\n\nOn ${c.path}:${first === c.line ? c.line : `${first}-${c.line}`} in #${issue.number}.`
  const sha = await commitFiles(dir, detail.headSha, [{ path: c.path, content: file.join('\n') }], message, me)
  await updateRef(dir, `refs/heads/${pull.head}`, sha, detail.headSha).catch(() => {
    throw createError({ statusCode: 409, message: t('{head} moved meanwhile: try again', { head: pull.head }) })
  })
  await refMoved(dir, repo, user.id, { old: detail.headSha, sha, ref: `refs/heads/${pull.head}` }).catch(() => {})
  return { sha }
})
