/** The contexts the repo's CI has reported lately, to pick required checks from. */
export default defineEventHandler(async event => {
  const { repo } = await openRepo(event, 'maintain')
  return all<{ context: string }>('SELECT context FROM commit_statuses WHERE repo_id = ? GROUP BY context ORDER BY max(updated_at) DESC LIMIT 50', repo.id).map(r => r.context)
})
