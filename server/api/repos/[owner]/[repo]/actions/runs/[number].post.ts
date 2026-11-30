import { z } from 'zod'

const body = z.object({ action: z.enum(['cancel', 'rerun']) })

/** Cancels a wfRun, or runs its workflow again (a new wfRun). */
export default defineEventHandler(async event => {
  const { repo, dir } = await openRepo(event, 'write')
  const user = requireUser(event)
  const { action } = await readValidatedBody(event, body.parse)
  const wfRun = one<RunRow>(`SELECT ${RUN_COLUMNS} FROM action_runs WHERE repo_id = ? AND number = ?`, repo.id, Number(getRouterParam(event, 'number')))
  if (!wfRun)
    throw createError({ statusCode: 404, statusMessage: 'No such run' })
  if (action === 'cancel') {
    cancelRun(wfRun.id)
    return { number: wfRun.number }
  }
  const id = await rerun(repo, dir, wfRun, user.id)
  if (!id)
    throw createError({ statusCode: 400, statusMessage: 'The workflow isn\'t at that commit any more, or no runner has registered' })
  return { number: runById(id)!.number }
})
