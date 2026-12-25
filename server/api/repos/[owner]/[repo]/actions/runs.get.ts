defineRouteMeta({
  openAPI: {
    tags: [
      'CI',
    ],
    summary: 'Workflow runs, newest first, and the repository\'s workflows',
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
        in: 'query',
        name: 'workflow',
        description: 'A workflow file',
        schema: {
          type: 'string',
        },
      },
      {
        in: 'query',
        name: 'page',
        description: 'From 1',
        schema: {
          type: 'integer',
        },
      },
    ],
  },
})

/**
 * The repo's workflow runs, newest first, 50 a page (?page=, ?workflow=<file>), and its workflows (from the default
 * branch) with whether they can be run by hand; `runners`: whether any runner has registered with the site.
 */
export default defineEventHandler(async event => {
  const { repo, dir } = await openRepo(event)
  const query = getQuery(event)
  const workflow = query.workflow ? String(query.workflow) : null
  const runs = all<RunRow & { actor: string | null }>(
    `SELECT ${RUN_COLUMNS.replace(/(^\s*|,\s+)(\w+)/g, '$1r.$2')}, u.name AS actor FROM action_runs r LEFT JOIN users u ON u.id = r.actor_id
     WHERE r.repo_id = ? AND (? IS NULL OR r.workflow = ?) ORDER BY r.id DESC LIMIT 51 OFFSET ?`,
    repo.id,
    workflow,
    workflow,
    pageOffset(query.page),
  )
  const refs = await listRefs(dir)
  const head = await defaultBranch(dir, refs)
  const sha = refs.find(r => r.kind === 'branch' && r.name === head)?.commit
  const files = sha ? await workflowFiles(dir, sha).catch(() => []) : []
  return {
    runs: runs.slice(0, 50).map(({ payload: _, ...r }) => r),
    more: runs.length > 50,
    branch: head,
    workflows: files.map(f => {
      const w = parseWorkflow(f.text, f.path)
      return 'error' in w
        ? { path: f.path, name: f.path.split('/').pop()!, error: w.error, dispatch: false, inputs: {} }
        : { path: f.path, name: w.name, error: null, dispatch: 'workflow_dispatch' in w.on, inputs: (w.on.workflow_dispatch as { inputs?: Record<string, { description?: string, default?: string }> } | null)?.inputs ?? {} }
    }),
    runners: !!one('SELECT 1 FROM action_runners LIMIT 1'),
  }
})
