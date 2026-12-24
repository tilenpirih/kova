import { z } from 'zod'

const body = z.object({ action: z.enum(['cancel', 'rerun', 'approve']) })

/** Cancels a run, runs its workflow again (a new run), or lets one from a fork go (RunRow.held). */
export default defineEventHandler(async event => {
  const { repo, dir } = await openRepo(event, 'write')
  const user = requireUser(event)
  const { action } = await readValidatedBody(event, body.parse)
  const wfRun = one<RunRow>(`SELECT ${RUN_COLUMNS} FROM action_runs WHERE repo_id = ? AND number = ?`, repo.id, Number(getRouterParam(event, 'number')))
  if (!wfRun)
    throw createError({ statusCode: 404, message: t('No such run') })
  if (action === 'cancel') {
    cancelRun(wfRun.id)
    return { number: wfRun.number }
  }
  if (action === 'approve') {
    if (!approveRun(wfRun.id))
      throw createError({ statusCode: 409, message: t('It isn\'t waiting for approval any more') })
    return { number: wfRun.number }
  }
  const id = await rerun(repo, dir, wfRun, user.id)
  if (!id)
    throw createError({ statusCode: 400, message: t('The workflow isn\'t at that commit any more, or no runner has registered') })
  return { number: runById(id)!.number }
})
