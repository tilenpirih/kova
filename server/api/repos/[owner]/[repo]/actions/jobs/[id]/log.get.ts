import { createReadStream } from 'node:fs'
import { readFile } from 'node:fs/promises'

/**
 * A job's log from line ?from= on (the page asks for the new lines while it runs): each line's time and text. ?raw: all
 * of it as a text file.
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
  const from = whole(getQuery(event).from, 0, Number.MAX_SAFE_INTEGER)
  // ponytail: reads the whole file for the lines after `from`; an offset index if logs get to many megabytes.
  const text = from < job.logLines ? await readFile(jobLogFile(repo.id, job.id), 'utf8').catch(() => '') : ''
  const lines = text.split('\n').slice(from, job.logLines).map(line => {
    const tab = line.indexOf('\t')
    return { time: line.slice(0, tab), text: line.slice(tab + 1) }
  })
  return { from, lines, total: job.logLines }
})
