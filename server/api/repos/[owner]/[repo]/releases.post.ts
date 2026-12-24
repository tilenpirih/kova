import { z } from 'zod'

const body = z.object({
  id: z.number().int().optional(),
  tag: z.string().trim().min(1).max(100),
  /** A new tag points at this branch or commit (the default branch). */
  target: z.string().trim().max(200).optional(),
  title: z.string().trim().max(200).default(''),
  body: z.string().max(65_536).default(''),
  draft: z.boolean().default(false),
  prerelease: z.boolean().default(false),
})

/** Creates a release (and its tag, if there's none yet), or changes one (`id`). */
export default defineEventHandler(async event => {
  const user = requireUser(event)
  const { repo, access, dir } = await openRepo(event)
  requireWrite(access)
  const input = await readValidatedBody(event, body.parse)
  const taken = () => createError({ statusCode: 409, message: t('{tag} has a release already', { tag: input.tag }) })
  const isTaken = () => one('SELECT 1 FROM releases WHERE repo_id = ? AND tag = ? AND id IS NOT ?', repo.id, input.tag, input.id ?? null)
  if (isTaken())
    throw taken()

  const refs = await listRefs(dir)
  if (!refs.some(r => r.kind === 'tag' && r.name === input.tag)) {
    if (!await isRefName(`refs/tags/${input.tag}`))
      throw createError({ statusCode: 400, message: t('"{tag}" can\'t be a tag\'s name', { tag: input.tag }) })
    if (!canTag(repo.id, access, input.tag))
      throw createError({ statusCode: 403, message: t('{tag} is protected: you can\'t make it', { tag: input.tag }) })
    const target = input.target || await defaultBranch(dir, refs)
    if (!target)
      throw createError({ statusCode: 400, message: t('The repository is empty: push something to tag first') })
    // A lightweight tag, made only if it still doesn't exist.
    const { commit } = await openSpec(dir, target)
    await updateRef(dir, `refs/tags/${input.tag}`, commit, '').catch(() => {
      throw createError({ statusCode: 409, message: t('Someone just made {tag}: reload and try again', { tag: input.tag }) })
    })
    // As if it was pushed: workflows on tags run, push mirrors and webhooks get it.
    await refMoved(dir, repo, user.id, { old: '0'.repeat(commit.length), sha: commit, ref: `refs/tags/${input.tag}` }).catch(() => {})
  }

  const title = input.title || input.tag
  const { id, wasOut } = transaction(() => {
    // Asked again: someone may have made it during the waits above.
    if (isTaken())
      throw taken()
    if (!input.id) {
      const id = insert(
        'INSERT INTO releases (repo_id, tag, title, body, draft, prerelease, author_id) VALUES (?, ?, ?, ?, ?, ?, ?)',
        repo.id,
        input.tag,
        title,
        input.body,
        Number(input.draft),
        Number(input.prerelease),
        user.id,
      )
      return { id, wasOut: false }
    }
    const was = one<{ draft: number }>('SELECT draft FROM releases WHERE id = ? AND repo_id = ?', input.id, repo.id)
    if (!was)
      throw createError({ statusCode: 404, message: t('No such release') })
    run(
      'UPDATE releases SET tag = ?, title = ?, body = ?, draft = ?, prerelease = ? WHERE id = ? AND repo_id = ?',
      input.tag,
      title,
      input.body,
      Number(input.draft),
      Number(input.prerelease),
      input.id,
      repo.id,
    )
    return { id: input.id, wasOut: !was.draft }
  })
  // A draft going out is the release.
  if (!wasOut && !input.draft)
    releaseEvent(repo, input.tag, title, user.id)
  return { id }
})
