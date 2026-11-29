import { z } from 'zod'

// GitHub's field names, so a CI's GitHub status step can post here unchanged (but for the URL).
const body = z.object({
  state: z.enum(['pending', 'success', 'failure', 'error']),
  target_url: z.url({ protocol: /^https?$/ }).max(2000).nullish(),
  description: z.string().max(140).nullish(),
  context: z.string().trim().min(1).max(100).default('default'),
})

/**
 * Sets a commit's status for one context, for an outside CI: POST /api/repos/<owner>/<repo>/statuses/<sha> with a
 * personal access token (Authorization: Bearer <token>) of someone with write access.
 */
export default defineEventHandler(async event => {
  const user = requireUser(event)
  const { repo, dir } = await openRepo(event, 'write')
  const sha = await openCommit(dir, getRouterParam(event, 'sha') ?? '')
  const input = await readValidatedBody(event, body.parse)
  run(
    `INSERT INTO commit_statuses (repo_id, sha, context, state, description, target_url, creator_id) VALUES (?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT (repo_id, sha, context) DO UPDATE SET state = excluded.state, description = excluded.description,
       target_url = excluded.target_url, creator_id = excluded.creator_id, updated_at = excluded.updated_at`,
    repo.id,
    sha,
    input.context,
    input.state,
    input.description ?? '',
    input.target_url ?? '',
    user.id,
  )
  return { sha, context: input.context, state: input.state }
})
