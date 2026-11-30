/** Pushes to one push mirror now; the error, if any, comes back as one. */
export default defineEventHandler(async event => {
  const { repo } = await openRepo(event, 'maintain')
  const id = Number(getRouterParam(event, 'id'))
  if (!one('SELECT 1 FROM push_mirrors WHERE id = ? AND repo_id = ?', id, repo.id))
    throw createError({ statusCode: 404, statusMessage: 'No such mirror' })
  await pushMirrors(repo, id)
  const error = one<{ error: string | null }>('SELECT error FROM push_mirrors WHERE id = ?', id)?.error
  if (error)
    throw createError({ statusCode: 502, statusMessage: error })
  return { ok: true }
})
