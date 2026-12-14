/** Removes a webhook and its delivery log. */
export default defineEventHandler(async event => {
  const { repo } = await openRepo(event, 'maintain')
  const hook = one<{ id: number, url: string }>('SELECT id, url FROM webhooks WHERE id = ? AND repo_id = ?', Number(getRouterParam(event, 'id')), repo.id)
  if (hook) {
    run('DELETE FROM webhooks WHERE id = ?', hook.id)
    const url = new URL(hook.url)
    audit(event, 'repo.webhook_removed', repoTarget(repo), { url: url.origin + url.pathname })
  }
  return { ok: true }
})
