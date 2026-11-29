import { z } from 'zod'

const body = z.discriminatedUnion('action', [
  // The stopwatch: one runs per person at a time; starting one here stops any other.
  z.object({ action: z.literal('start') }),
  z.object({ action: z.literal('stop'), note: z.string().trim().max(500).default('') }),
  // Time worked without the stopwatch.
  z.object({
    action: z.literal('add'),
    seconds: z.number().int().min(60).max(24 * 3600),
    startedAt: z.iso.datetime({ offset: true }).optional(),
    note: z.string().trim().max(500).default(''),
  }),
])

/** Time tracking on an issue, for people with write access (the team). */
export default defineEventHandler(async event => {
  const user = requireUser(event)
  const { access, issue } = await openIssue(event)
  requireWrite(access)
  const input = await readValidatedBody(event, body.parse)
  transaction(() => {
    if (input.action !== 'add')
      stopTimer(user.id, input.action === 'stop' ? input.note : '')
    if (input.action === 'start')
      run('INSERT INTO time_entries (issue_id, user_id, started_at) VALUES (?, ?, ?)', issue.id, user.id, now())
    if (input.action === 'add') {
      const startedAt = input.startedAt ? new Date(input.startedAt).toISOString().replace(/\.\d+Z$/, 'Z') : new Date(Date.now() - input.seconds * 1000).toISOString().replace(/\.\d+Z$/, 'Z')
      run('INSERT INTO time_entries (issue_id, user_id, started_at, seconds, note) VALUES (?, ?, ?, ?, ?)', issue.id, user.id, startedAt, input.seconds, input.note)
    }
  })
  return { ok: true }
})
