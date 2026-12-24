import { Buffer } from 'node:buffer'
import { z } from 'zod'

const MAX_BYTES = 25 * 1024 * 1024
const path = z.string().min(1).max(1000)
const body = z.object({
  branch: z.string().min(1),
  /** The commit the changes were made on: if the branch has moved since, nothing is committed. */
  parent: z.string().regex(/^[0-9a-f]{40,64}$/),
  message: z.string().trim().min(1).max(5000),
  /** Commit to a new branch from `parent` instead, to open a pull request with. */
  newBranch: z.string().trim().max(200).optional(),
  changes: z.array(z.union([
    z.object({ path, content: z.string().nullable(), base64: z.boolean().optional() }),
    z.object({ path, from: path }),
  ])).min(1).max(100),
})

/** Files written, uploaded, deleted or renamed in the browser, as one commit on a branch (protection rules apply). */
export default defineEventHandler(async event => {
  const user = requireUser(event)
  const { repo, access, dir } = await openRepo(event, 'write')
  // Before reading: the whole body is held in memory, uploads as base64.
  if (Number(getHeader(event, 'content-length')) > MAX_BYTES * 1.4)
    throw createError({ statusCode: 413, message: t('Up to 25 MB at a time') })
  const input = await readValidatedBody(event, body.parse)
  const refs = await listRefs(dir)
  const branch = refs.find(r => r.kind === 'branch' && r.name === input.branch)
  if (!branch)
    throw createError({ statusCode: 404, message: t('No branch {branch}', { branch: input.branch }) })
  const target = input.newBranch || input.branch
  if (input.newBranch && (refs.some(r => r.kind === 'branch' && r.name === input.newBranch) || !await isRefName(`refs/heads/${input.newBranch}`)))
    throw createError({ statusCode: 400, message: t('{newBranch} exists or can\'t be a branch\'s name', { newBranch: input.newBranch }) })
  if (!canPushTo(repo.id, access, target))
    throw createError({ statusCode: 403, message: t('{target} is protected: commit to a new branch and open a pull request', { target }) })
  if (!input.newBranch && branch.commit !== input.parent)
    throw createError({ statusCode: 409, message: t('{target} has changed since you opened it: copy your changes, reload and try again', { target }) })
  await openCommit(dir, input.parent)

  const written = input.changes.flatMap(c => 'from' in c || c.content === null ? [] : [c.path])
  // ponytail: a file moved in or out of LFS's paths stays as it is, pointer or not.
  const inLfs = written.length ? await lfsPaths(dir, input.parent, written) : new Set<string>()
  const changes = await Promise.all(input.changes.map(async (c): Promise<FileChange> => {
    if ('from' in c || c.content === null)
      return c
    const content = c.base64 ? Buffer.from(c.content, 'base64') : c.content
    return { path: c.path, content: inLfs.has(c.path) ? await lfsClean(dir, content) : content }
  }))
  const me = { name: user.fullName || user.name, email: user.email }
  const sha = await commitFiles(dir, input.parent, changes, input.message, me).catch((error: Error) => {
    throw createError({ statusCode: 400, message: error.message.split('\n')[0] })
  })
  const [before, after] = await Promise.all([input.parent, sha].map(c => git(dir, ['rev-parse', `${c}^{tree}`])))
  if (before === after)
    throw createError({ statusCode: 400, message: t('Nothing changed') })
  await updateRef(dir, `refs/heads/${target}`, sha, input.newBranch ? '' : input.parent).catch(() => {
    throw createError({ statusCode: 409, message: t('{target} has changed meanwhile: try again', { target }) })
  })
  run('UPDATE repos SET pushed_at = ? WHERE id = ?', now(), repo.id)
  await refMoved(dir, repo, user.id, { old: input.newBranch ? '0'.repeat(sha.length) : input.parent, sha, ref: `refs/heads/${target}` }).catch(() => {})
  return { branch: target, commit: sha }
})
