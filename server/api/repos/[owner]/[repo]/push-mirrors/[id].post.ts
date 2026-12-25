/** Pushes to one push mirror now; the error, if any, comes back as one. One that takes long goes on by itself (`done`). */
export default defineEventHandler(async event => {
  const { repo } = await openRepo(event, 'maintain')
  const id = Number(getRouterParam(event, 'id'))
  if (!one('SELECT 1 FROM push_mirrors WHERE id = ? AND repo_id = ?', id, repo.id))
    throw createError({ statusCode: 404, message: t('No such mirror') })
  const done = await pushMirrorNow(repo, id)
  const error = one<{ error: string | null }>('SELECT error FROM push_mirrors WHERE id = ?', id)?.error
  if (done && error)
    throw createError({ statusCode: 502, message: error })
  return { done }
})
