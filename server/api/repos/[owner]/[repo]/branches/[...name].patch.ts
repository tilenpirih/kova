import { z } from 'zod'

defineRouteMeta({
  openAPI: {
    tags: [
      'Repositories',
    ],
    summary: 'Rename a branch; its pull requests and its protection rule follow',
  },
})

const body = z.object({ name: z.string().trim().min(1).max(200) })

/**
 * Renames a branch: its open pull requests, and a protection rule of its name, follow. Write access and the right to
 * delete it (its old name goes); the default branch is for admins.
 */
export default defineEventHandler(async event => {
  requireUser(event)
  const { repo, dir, access } = await openRepo(event, 'write')
  const branch = await openBranch(dir, getRouterParam(event, 'name', { decode: true }) ?? '')
  const { name } = await readValidatedBody(event, body.parse)
  if (name === branch.name)
    return { name }
  const isDefault = branch.name === await defaultBranch(dir, await listRefs(dir))
  if (isDefault && !hasAccess(access, 'admin'))
    throw createError({ statusCode: 403, message: t('Only admins rename the default branch') })
  const rules = protectionRules(repo.id)
  const rule = ruleFor(rules, branch.name)
  if (rule && !rule.allowDeletion && !hasAccess(access, 'admin'))
    throw createError({ statusCode: 409, message: t('{name} is protected against deletion', { name: branch.name }) })
  if (!canPushTo(repo.id, access, name))
    throw createError({ statusCode: 403, message: t('{name} is protected: you can\'t push to it', { name }) })
  if (!await isRefName(`refs/heads/${name}`) || (await listRefs(dir)).some(r => r.kind === 'branch' && r.name === name))
    throw createError({ statusCode: 400, message: t('{newBranch} exists or can\'t be a branch\'s name', { newBranch: name }) })
  await renameBranch(dir, branch, name, isDefault).catch(() => {
    // "a" can't become "a/b" while others are under it, and the other way round.
    throw createError({ statusCode: 409, message: t('Can\'t be renamed to {name}: another branch is in the way, or it moved meanwhile', { name }) })
  })
  transaction(() => {
    run('UPDATE pull_requests SET base = ? WHERE base = ? AND merged_at IS NULL AND issue_id IN (SELECT id FROM issues WHERE repo_id = ? AND closed_at IS NULL)', name, branch.name, repo.id)
    // Its own pull requests, and those it has open in the repo it's a fork of.
    run(
      `UPDATE pull_requests SET head = ? WHERE head = ? AND merged_at IS NULL AND issue_id IN (SELECT id FROM issues WHERE closed_at IS NULL)
       AND (head_repo_id = ? OR (head_owner IS NULL AND issue_id IN (SELECT id FROM issues WHERE repo_id = ?)))`,
      name,
      branch.name,
      repo.id,
      repo.id,
    )
    run('UPDATE OR IGNORE protected_branches SET pattern = ? WHERE repo_id = ? AND pattern = ?', name, repo.id, branch.name)
  })
  audit(event, 'repo.branch_renamed', repoTarget(repo), { from: branch.name, name })
  queuePushMirrors(repo.id)
  if (isDefault)
    await refreshSchedules(repo.id, dir).catch(() => {})
  return { name }
})
