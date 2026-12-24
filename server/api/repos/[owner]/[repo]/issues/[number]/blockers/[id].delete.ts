/** This issue doesn't wait for that one (`id`, as the issue's blockedBy has it) any more. */
export default defineEventHandler(async event => {
  const { issue } = await openIssue(event, 'write')
  run('DELETE FROM issue_blockers WHERE issue_id = ? AND blocked_by = ?', issue.id, Number(getRouterParam(event, 'id')))
  return { ok: true }
})
