import type { Milestone } from '#shared/types/issues'

/** ?state=open (the default), closed or all; open ones by due date (none last), closed ones newest first. */
export default defineEventHandler(async event => {
  const { repo } = await openRepo(event)
  const state = String(getQuery(event).state ?? 'open')
  const where = state === 'all' ? '' : state === 'closed' ? 'AND m.closed_at IS NOT NULL' : 'AND m.closed_at IS NULL'
  return all<Milestone>(
    `SELECT m.id, m.title, m.description, m.due_on AS dueOn, m.closed_at AS closedAt,
       (SELECT count(*) FROM issues i WHERE i.milestone_id = m.id AND i.closed_at IS NULL) AS open,
       (SELECT count(*) FROM issues i WHERE i.milestone_id = m.id AND i.closed_at IS NOT NULL) AS closed
     FROM milestones m WHERE m.repo_id = ? ${where}
     ORDER BY m.closed_at DESC, m.due_on IS NULL, m.due_on, m.title`,
    repo.id,
  )
})
