import { z } from 'zod'

const body = z.object({ owner: z.string().min(1), repo: z.string().min(1) })

/**
 * Moves an issue to another repo, GitLab's way: a copy opens there with its comments, labels and milestone by name,
 * people, subscriptions and tracked time; this one closes, saying where it went, so its links still lead somewhere.
 * Write access to both.
 */
export default defineEventHandler(async event => {
  const user = requireUser(event)
  const { repo, access, issue } = await openIssue(event)
  requireWrite(access)
  if (findPull(issue.id))
    throw createError({ statusCode: 400, message: t('A pull request stays with its branches') })
  if (issue.closedAt)
    throw createError({ statusCode: 400, message: t('Reopen it to move it') })
  const input = await readValidatedBody(event, body.parse)
  const target = findRepo(input.owner, input.repo)
  if (!target || !accessTo(target, user))
    throw createError({ statusCode: 404, message: t('No repository {owner}/{repo}', { owner: input.owner, repo: input.repo }) })
  if (target.id === repo.id)
    throw createError({ statusCode: 400, message: t('It\'s in that repository already') })
  if (!hasAccess(accessTo(target, user), 'write'))
    throw createError({ statusCode: 403, message: t('You need write access to {owner}/{name}', { owner: target.owner, name: target.name }) })
  const moved = transaction(() => {
    const copy = copyIssue(issue.id, target.id)
    run(
      `INSERT INTO comments (issue_id, author_id, body, kind, created_at, updated_at, edited_at)
       SELECT ?, author_id, body, kind, created_at, updated_at, edited_at FROM comments WHERE issue_id = ? AND pending = 0 AND path IS NULL ORDER BY id`,
      copy.id,
      issue.id,
    )
    // Reactions: the copies are in the same order as the comments they were made from.
    const numbered = 'SELECT id, row_number() OVER (ORDER BY id) AS n FROM comments WHERE issue_id = ? AND pending = 0 AND path IS NULL'
    run('INSERT INTO reactions (issue_id, user_id, emoji, created_at) SELECT ?, user_id, emoji, created_at FROM reactions WHERE issue_id = ? AND comment_id IS NULL', copy.id, issue.id)
    run(
      `INSERT INTO reactions (issue_id, comment_id, user_id, emoji, created_at)
       SELECT ?, b.id, x.user_id, x.emoji, x.created_at FROM (${numbered}) a JOIN (${numbered}) b ON b.n = a.n JOIN reactions x ON x.comment_id = a.id`,
      copy.id,
      issue.id,
      copy.id,
    )
    run('INSERT INTO comments (issue_id, author_id, body, kind) VALUES (?, ?, ?, \'moved_from\')', copy.id, user.id, `${repo.owner}/${repo.name}#${issue.number}`)
    run('INSERT INTO issue_subscriptions (user_id, issue_id, subscribed) SELECT user_id, ?, subscribed FROM issue_subscriptions WHERE issue_id = ?', copy.id, issue.id)
    run('UPDATE time_entries SET issue_id = ? WHERE issue_id = ?', copy.id, issue.id)
    // The repeat goes with it.
    run('UPDATE issues SET (repeat, repeat_at, repeat_from) = (SELECT repeat, repeat_at, repeat_from FROM issues WHERE id = ?) WHERE id = ?', issue.id, copy.id)
    run('UPDATE issues SET closed_at = ?, updated_at = ?, repeat = NULL, repeat_at = NULL, repeat_from = NULL WHERE id = ?', now(), now(), issue.id)
    run('INSERT INTO comments (issue_id, author_id, body, kind) VALUES (?, ?, ?, \'moved_to\')', issue.id, user.id, `${target.owner}/${target.name}#${copy.number}`)
    return copy
  })
  issueEvent(repo, issue.id, 'closed', user.id)
  issueEvent(target, moved.id, 'opened', user.id)
  return { owner: target.owner, repo: target.name, number: moved.number }
})
