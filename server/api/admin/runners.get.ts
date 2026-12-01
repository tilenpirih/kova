/** The runners that registered, and the token new ones register with. */
export default defineEventHandler(event => {
  requireAdmin(event)
  return {
    token: runnerRegistrationToken(),
    runners: all<{ id: number, name: string, labels: string, version: string, createdAt: string, seenAt: string | null, busy: number, priority: number }>(
      `SELECT a.id, a.name, a.labels, a.version, a.created_at AS createdAt, a.seen_at AS seenAt, a.priority,
         (SELECT count(*) FROM action_jobs j WHERE j.runner_id = a.id AND j.status = 'running') AS busy
       FROM action_runners a ORDER BY a.name`,
    ).map(r => ({ ...r, labels: JSON.parse(r.labels) as string[] })),
  }
})
