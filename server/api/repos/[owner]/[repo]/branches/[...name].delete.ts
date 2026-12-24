/** Deletes a branch: write access, not the default branch, and not one protected against deletion. */
export default defineEventHandler(async event => {
  const user = requireUser(event)
  const { repo, dir } = await openRepo(event, 'write')
  const branch = await openBranch(dir, getRouterParam(event, 'name', { decode: true }) ?? '')
  if (branch.name === await defaultBranch(dir, await listRefs(dir)))
    throw createError({ statusCode: 409, message: t('The default branch stays') })
  const rule = ruleFor(protectionRules(repo.id), branch.name)
  if (rule && !rule.allowDeletion)
    throw createError({ statusCode: 409, message: t('{name} is protected against deletion', { name: branch.name }) })
  await deleteRef(dir, branch.full, branch.commit)
  await refMoved(dir, repo, user.id, { old: branch.commit, sha: '0'.repeat(branch.commit.length), ref: branch.full }).catch(() => {})
  return { ok: true }
})
