/** The repo's CI secrets (names only: their values never come back) and variables. */
export default defineEventHandler(async event => {
  const { repo } = await openRepo(event, 'maintain')
  const rows = all<{ name: string, value: string, secret: number, updatedAt: string }>('SELECT name, value, secret, updated_at AS updatedAt FROM action_secrets WHERE repo_id = ? ORDER BY name', repo.id)
  return {
    secrets: rows.filter(r => r.secret).map(r => ({ name: r.name, updatedAt: r.updatedAt })),
    variables: rows.filter(r => !r.secret).map(r => ({ name: r.name, value: r.value, updatedAt: r.updatedAt })),
  }
})
