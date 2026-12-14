export default defineEventHandler(async event => {
  const { repo } = await openRepo(event, 'maintain')
  const mirror = one<{ id: number, url: string }>('SELECT id, url FROM push_mirrors WHERE id = ? AND repo_id = ?', Number(getRouterParam(event, 'id')), repo.id)
  if (mirror) {
    run('DELETE FROM push_mirrors WHERE id = ?', mirror.id)
    audit(event, 'repo.push_mirror_removed', repoTarget(repo), { url: mirror.url })
  }
  return { ok: true }
})
