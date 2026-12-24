import type { IssueRow } from '../../../../../utils/issues'
import { z } from 'zod'

defineRouteMeta({
  openAPI: {
    tags: [
      'Issues',
    ],
    summary: 'Change many issues or pull requests at once: close or reopen, add or remove a label, a person, a milestone',
  },
})

const body = z.object({
  numbers: z.array(z.number().int()).min(1).max(100),
  state: z.enum(['open', 'closed']).optional(),
  /** Label ids and user names added to what each has, or taken off it. */
  addLabels: z.array(z.number().int()).max(20).default([]),
  removeLabels: z.array(z.number().int()).max(20).default([]),
  addAssignees: z.array(z.string()).max(20).default([]),
  removeAssignees: z.array(z.string()).max(20).default([]),
  milestone: z.number().int().nullable().optional(),
})

/** The same change to many issues of a repo, for people with write access: how many it reached. */
export default defineEventHandler(async event => {
  const user = requireUser(event)
  const { dir, repo } = await openRepo(event, 'write')
  const input = await readValidatedBody(event, body.parse)
  const see = seeConfidential(user)
  const issues = all<IssueRow & { merged: number }>(
    `SELECT i.id, i.closed_at AS closedAt, p.merged_at IS NOT NULL AS merged FROM issues i LEFT JOIN pull_requests p ON p.issue_id = i.id
     WHERE i.repo_id = ? AND i.number IN (SELECT value FROM json_each(?)) AND ${see.where}`,
    repo.id,
    JSON.stringify(input.numbers),
    ...see.params,
  )
  const [labels, assignees] = [labelsOf(issues.map(i => i.id)), assigneesOf(issues.map(i => i.id))]
  // One that stays as it is (a label it has already) isn't marked as changed.
  const next = <T>(now: T[], add: T[], remove: T[]) => {
    const to = [...new Set([...now, ...add])].filter(x => !remove.includes(x))
    return to.length === now.length && to.every(x => now.includes(x)) ? undefined : to
  }
  let changed = 0
  for (const issue of issues) {
    const change = {
      // A merged pull request doesn't reopen.
      state: input.state && !issue.merged && (input.state === 'closed') !== !!issue.closedAt ? input.state : undefined,
      labels: next((labels.get(issue.id) ?? []).map(l => l.id), input.addLabels, input.removeLabels),
      assignees: next(assignees.get(issue.id) ?? [], input.addAssignees, input.removeAssignees),
      milestone: input.milestone,
    }
    if (Object.values(change).every(v => v === undefined))
      continue
    changeIssue(repo, issue, change, user.id)
    if (change.state === 'open')
      await dropApprovals(dir, repo, issue.id, user.id)
    changed++
  }
  return { changed }
})
