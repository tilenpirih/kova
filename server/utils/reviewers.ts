import type { RepoRow } from './repo'

/** Who was asked to review a pull request and hasn't yet. */
export function askedReviewers(issueId: number) {
  return all<{ name: string }>('SELECT u.name FROM review_requests q JOIN users u ON u.id = q.user_id WHERE q.issue_id = ? ORDER BY q.created_at, u.name', issueId).map(u => u.name)
}

/**
 * Asks these people (user names) for a review, and no one else: those left out are no longer asked. Someone who has
 * reviewed already is asked again. The newly asked hear of it.
 */
export function askReviewers(repo: RepoRow, issue: { id: number, authorId: number | null }, names: string[], actorId: number) {
  const people = [...new Set(names)].map(name => userById(userId(name))!)
  for (const person of people) {
    if (person.id === issue.authorId)
      throw createError({ statusCode: 400, message: t('Not on your own pull request') })
    if (!hasAccess(accessTo(repo, person), 'write'))
      throw createError({ statusCode: 400, message: t('{name} can\'t review here: it takes write access to the repository', { name: person.name }) })
  }
  const added = transaction(() => {
    const before = new Set(all<{ id: number }>('SELECT user_id AS id FROM review_requests WHERE issue_id = ?', issue.id).map(r => r.id))
    for (const id of before) {
      if (!people.some(p => p.id === id))
        run('DELETE FROM review_requests WHERE issue_id = ? AND user_id = ?', issue.id, id)
    }
    const added = people.map(p => p.id).filter(id => !before.has(id))
    for (const id of added) {
      run('INSERT INTO review_requests (issue_id, user_id, asked_by) VALUES (?, ?, ?)', issue.id, id, actorId)
      // They follow it from now on, unless they muted it.
      run('INSERT OR IGNORE INTO issue_subscriptions (user_id, issue_id, subscribed) VALUES (?, ?, 1)', id, issue.id)
    }
    return added
  })
  reviewRequestedEvent(repo, issue.id, added, actorId)
}
