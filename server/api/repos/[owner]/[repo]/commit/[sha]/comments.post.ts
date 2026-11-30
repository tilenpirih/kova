import { z } from 'zod'

const body = z.object({
  body: z.string().trim().min(1).max(65_536),
  path: z.string().min(1).max(4096),
  line: z.number().int().min(1),
  side: z.enum(['additions', 'deletions']),
})

/** A comment on a line of a commit's diff: anyone signed in who can see the repo, as with issues. */
export default defineEventHandler(async event => {
  const user = requireUser(event)
  const { repo, dir } = await openRepo(event)
  const sha = await openCommit(dir, getRouterParam(event, 'sha') ?? '')
  const input = await readValidatedBody(event, body.parse)
  const id = insert(
    'INSERT INTO commit_comments (repo_id, sha, path, side, line, author_id, body) VALUES (?, ?, ?, ?, ?, ?, ?)',
    repo.id,
    sha,
    input.path,
    input.side,
    input.line,
    user.id,
    input.body,
  )
  const [subject = '', email = ''] = (await git(dir, ['show', '-s', '--format=%s%x1f%ae', sha])).trim().split('\x1F')
  commitCommentEvent(repo, { sha, subject, email }, id, user.id)
  return { id }
})
