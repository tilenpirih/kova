import type { Label } from '#shared/types/issues'

export default defineEventHandler(async event => {
  const { repo } = await openRepo(event)
  return all<Label & { issues: number, removeOnClose: number }>(
    `SELECT l.id, l.name, l.color, l.description, l.remove_on_close AS removeOnClose,
       coalesce(n.issues, 0) AS issues
     FROM labels l LEFT JOIN (
       SELECT il.label_id, count(*) AS issues FROM issues i JOIN issue_labels il ON il.issue_id = i.id WHERE i.repo_id = ? AND i.closed_at IS NULL GROUP BY il.label_id
     ) n ON n.label_id = l.id
     WHERE l.repo_id = ? ORDER BY l.name`,
    repo.id,
    repo.id,
  ).map(l => ({ ...l, removeOnClose: !!l.removeOnClose }))
})
