import { z } from 'zod'

defineRouteMeta({
  openAPI: {
    tags: ['Issues'],
    summary: 'An issue waits for another one ("Blocked by"): `issue` is 12, #12, owner/name#12 or its address',
    parameters: [
      { in: 'path', name: 'owner', required: true, schema: { type: 'string' } },
      { in: 'path', name: 'repo', required: true, schema: { type: 'string' } },
      { in: 'path', name: 'number', required: true, schema: { type: 'integer' } },
    ],
    requestBody: { required: true, content: { 'application/json': { schema: { type: 'object', properties: { issue: { type: 'string' } }, required: ['issue'] } } } },
  },
})

const body = z.object({ issue: z.string().trim().min(1).max(500) })

/** This issue waits for another one. */
export default defineEventHandler(async event => {
  const user = requireUser(event)
  const { repo, issue } = await openIssue(event, 'write')
  addBlocker(repo, issue.id, (await readValidatedBody(event, body.parse)).issue, user)
  return { blockedBy: linkedIssues(issue.id, 'by', user) }
})
