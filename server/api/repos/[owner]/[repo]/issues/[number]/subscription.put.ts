import { z } from 'zod'

const body = z.object({ subscribed: z.boolean() })

/** Hear of everything on this issue (true), or of nothing but @mentions and assignments (false). */
export default defineEventHandler(async event => {
  const user = requireUser(event)
  const { issue } = await openIssue(event)
  const { subscribed } = await readValidatedBody(event, body.parse)
  run(
    'INSERT INTO issue_subscriptions (user_id, issue_id, subscribed) VALUES (?, ?, ?) ON CONFLICT DO UPDATE SET subscribed = excluded.subscribed',
    user.id,
    issue.id,
    Number(subscribed),
  )
  return { subscribed }
})
