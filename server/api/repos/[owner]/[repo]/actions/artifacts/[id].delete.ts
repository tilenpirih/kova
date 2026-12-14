/** Deletes an artifact before its days are up (write access). */
export default defineEventHandler(async event => {
  const { repo } = await openRepo(event, 'write')
  const artifact = one<{ id: number, name: string }>(
    'SELECT a.id, a.name FROM action_artifacts a JOIN action_runs r ON r.id = a.run_id WHERE a.id = ? AND r.repo_id = ?',
    Number(getRouterParam(event, 'id')),
    repo.id,
  )
  if (!artifact)
    throw createError({ statusCode: 404, message: $t('No such artifact') })
  await deleteArtifact(repo.id, artifact.id)
  return { ok: true }
})
