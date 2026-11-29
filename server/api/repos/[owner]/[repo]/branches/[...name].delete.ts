/** Deletes a branch: write access, not the default branch, and not one protected against deletion. */
export default defineEventHandler(async event => {
  const { repo, dir } = await openRepo(event, 'write')
  const branch = await openBranch(dir, getRouterParam(event, 'name', { decode: true }) ?? '')
  if (branch.name === await defaultBranch(dir, await listRefs(dir)))
    throw createError({ statusCode: 409, statusMessage: 'The default branch stays' })
  const rule = ruleFor(protectionRules(repo.id), branch.name)
  if (rule && !rule.allowDeletion)
    throw createError({ statusCode: 409, statusMessage: `${branch.name} is protected against deletion` })
  await deleteRef(dir, branch.full, branch.commit)
  return { ok: true }
})
