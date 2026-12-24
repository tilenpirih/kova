/** Unprotects a tag or pattern. */
export default defineEventHandler(async event => {
  const { repo } = await openRepo(event, 'maintain')
  const rule = one<{ id: number, pattern: string }>('SELECT id, pattern FROM protected_tags WHERE id = ? AND repo_id = ?', Number(getRouterParam(event, 'id')), repo.id)
  if (rule) {
    run('DELETE FROM protected_tags WHERE id = ?', rule.id)
    audit(event, 'repo.protection', repoTarget(repo), { pattern: rule.pattern, tag: true, removed: true })
  }
  return { ok: true }
})
