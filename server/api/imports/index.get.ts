import type { Service } from '../../utils/forges'

/** Your migrations, newest first: how each one is going, and the repo it made. */
export default defineEventHandler(event => {
  const user = requireUser(event)
  return all<{
    id: number
    service: Service
    url: string
    source: string
    status: 'queued' | 'running' | 'done' | 'failed'
    step: string
    warnings: string
    error: string | null
    target: string
    repoOwner: string | null
    repoName: string | null
    createdAt: string
    finishedAt: string | null
  }>(
    `SELECT i.id, i.service, i.url, i.source, i.status, i.step, i.warnings, i.error, o.name || '/' || i.name AS target,
       ro.name AS repoOwner, r.name AS repoName, i.created_at AS createdAt, i.finished_at AS finishedAt
     FROM imports i JOIN users o ON o.id = i.owner_id LEFT JOIN repos r ON r.id = i.repo_id LEFT JOIN users ro ON ro.id = r.owner_id
     WHERE i.user_id = ? ORDER BY i.id DESC LIMIT 50`,
    user.id,
  )
})
