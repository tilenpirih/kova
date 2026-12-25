defineRouteMeta({
  openAPI: {
    tags: [
      'CI',
    ],
    summary: 'A workflow run with its jobs and steps',
    parameters: [
      {
        in: 'path',
        name: 'owner',
        required: true,
        schema: {
          type: 'string',
        },
      },
      {
        in: 'path',
        name: 'repo',
        required: true,
        schema: {
          type: 'string',
        },
      },
      {
        in: 'path',
        name: 'number',
        required: true,
        schema: {
          type: 'integer',
        },
      },
    ],
  },
})

/** A run with its jobs and their steps, for its page (which asks again every few seconds while it runs). */
export default defineEventHandler(async event => {
  const { repo } = await openRepo(event)
  const wfRun = one<RunRow & { actor: string | null }>(
    `SELECT ${RUN_COLUMNS.replace(/(^\s*|,\s+)(\w+)/g, '$1r.$2')}, u.name AS actor FROM action_runs r LEFT JOIN users u ON u.id = r.actor_id WHERE r.repo_id = ? AND r.number = ?`,
    repo.id,
    Number(getRouterParam(event, 'number')),
  )
  if (!wfRun)
    throw createError({ statusCode: 404, message: t('No such run') })
  const jobs = all<JobRow & { runner: string | null }>(
    `SELECT ${JOB_COLUMNS.replace(/(^\s*|,\s+)(\w+)/g, '$1j.$2')}, a.name AS runner FROM action_jobs j LEFT JOIN action_runners a ON a.id = j.runner_id WHERE j.run_id = ? ORDER BY j.id`,
    wfRun.id,
  )
  const pull = wfRun.issueId ? one<{ number: number }>('SELECT number FROM issues WHERE id = ?', wfRun.issueId) : undefined
  // The run of its group it waits for.
  const before = wfRun.queued ? one<{ number: number }>('SELECT number FROM action_runs WHERE repo_id = ? AND concurrency = ? AND id <> ? AND queued = 0 AND held = 0 AND stopped_at IS NULL', repo.id, wfRun.concurrency, wfRun.id) : undefined
  const goingJob = (group: string) => one<{ number: number }>(
    `SELECT r.number FROM action_jobs j JOIN action_runs r ON r.id = j.run_id WHERE j.concurrency = ? AND r.repo_id = ? AND j.stopped_at IS NULL AND j.status IN ('waiting', 'running')`,
    group,
    repo.id,
  )?.number ?? null
  const { payload: _, cancels: _c, ...rest } = wfRun
  return {
    ...rest,
    pull: pull?.number ?? null,
    waitsFor: before?.number ?? null,
    artifacts: runArtifacts(wfRun.id).map(a => ({ id: a.id, name: a.name, size: a.size, expiresAt: a.expiresAt })),
    jobs: jobs.map(({ payload: _p, outputs: _o, cancels: _x, ...j }) => {
      const runsOn = JSON.parse(j.runsOn) as string[]
      return { ...j, waitsFor: j.queued ? goingJob(j.concurrency!) : null, needs: JSON.parse(j.needs) as string[], runsOn, runners: j.status === 'waiting' ? waitsForRunner(runsOn) : null, steps: JSON.parse(j.steps) }
    }),
  }
})
