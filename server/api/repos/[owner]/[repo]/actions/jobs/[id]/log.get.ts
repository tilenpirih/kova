import { readFile } from 'node:fs/promises'

/** A job's log from line ?from= on (the page asks for the new lines while it runs): each line's time and text. */
export default defineEventHandler(async event => {
  const { repo } = await openRepo(event)
  const job = one<{ id: number, logLines: number }>(
    'SELECT j.id, j.log_lines AS logLines FROM action_jobs j JOIN action_runs r ON r.id = j.run_id WHERE j.id = ? AND r.repo_id = ?',
    Number(getRouterParam(event, 'id')),
    repo.id,
  )
  if (!job)
    throw createError({ statusCode: 404, statusMessage: 'No such job' })
  const from = Math.max(0, Number(getQuery(event).from) || 0)
  // ponytail: reads the whole file for the lines after `from`; an offset index if logs get to many megabytes.
  const text = from < job.logLines ? await readFile(jobLogFile(repo.id, job.id), 'utf8').catch(() => '') : ''
  const lines = text.split('\n').slice(from, job.logLines).map(line => {
    const tab = line.indexOf('\t')
    return { time: line.slice(0, tab), text: line.slice(tab + 1) }
  })
  return { from, lines, total: job.logLines }
})
