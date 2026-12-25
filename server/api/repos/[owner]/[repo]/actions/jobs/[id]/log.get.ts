import { createReadStream } from 'node:fs'

/**
 * A job's log from line ?from= on, each line's time and text, half a megabyte at a time: the page asks for the next until
 * none come, and for the new ones while it runs. ?at= is where the last answer ended, so no line is counted twice. ?raw:
 * all of it as a text file.
 */
export default defineEventHandler(async event => {
  const { repo } = await openRepo(event)
  const job = one<{ id: number, logLines: number }>(
    'SELECT j.id, j.log_lines AS logLines FROM action_jobs j JOIN action_runs r ON r.id = j.run_id WHERE j.id = ? AND r.repo_id = ?',
    Number(getRouterParam(event, 'id')),
    repo.id,
  )
  if (!job)
    throw createError({ statusCode: 404, message: t('No such job') })
  if (getQuery(event).raw !== undefined) {
    setHeaders(event, { 'Content-Type': 'text/plain; charset=utf-8', 'Content-Disposition': `attachment; filename="${repo.name}-job-${job.id}.log"`, 'X-Content-Type-Options': 'nosniff' })
    return sendStreamed(event, createReadStream(jobLogFile(repo.id, job.id)))
  }
  const query = getQuery(event)
  const from = whole(query.from, 0, Number.MAX_SAFE_INTEGER)
  const at = query.at === undefined ? undefined : whole(query.at, 0, Number.MAX_SAFE_INTEGER)
  return { from, ...await readLog(jobLogFile(repo.id, job.id), from, at), total: job.logLines }
})
