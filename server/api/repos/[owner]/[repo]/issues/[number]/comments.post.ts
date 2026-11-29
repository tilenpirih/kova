import { z } from 'zod'

const body = z.object({ body: z.string().trim().min(1).max(65_536) })

export default defineEventHandler(async event => {
  const user = requireUser(event)
  const { issue } = await openIssue(event)
  const input = await readValidatedBody(event, body.parse)
  const id = insert('INSERT INTO comments (issue_id, author_id, body) VALUES (?, ?, ?)', issue.id, user.id, input.body)
  run('UPDATE issues SET updated_at = ? WHERE id = ?', now(), issue.id)
  return { id }
})
