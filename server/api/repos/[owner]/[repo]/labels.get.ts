import type { Label } from '#shared/types/issues'

export default defineEventHandler(async event => {
  const { repo } = await openRepo(event)
  return all<Label & { issues: number, removeOnClose: number }>(
    `SELECT l.id, l.name, l.color, l.description, l.remove_on_close AS removeOnClose,
       (SELECT count(*) FROM issue_labels il JOIN issues i ON i.id = il.issue_id WHERE il.label_id = l.id AND i.closed_at IS NULL) AS issues
     FROM labels l WHERE l.repo_id = ? ORDER BY l.name`,
    repo.id,
  ).map(l => ({ ...l, removeOnClose: !!l.removeOnClose }))
})
