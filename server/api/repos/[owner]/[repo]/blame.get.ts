import type { Blame } from '#shared/types/git'

// ponytail: same cutoff as the file view; past it git blame gets slow and the page heavy.
const MAX_BLOB = 1024 * 1024

/** Who last changed each line of `?spec=<ref>/<path>`. */
// A file's blame at a commit never changes, and git takes a while over a long history (~400 ms for git/git's
// wrapper.c): kept, and asked once however many ask at the same time. ~100–300 KB each.
const blames = memo<Blame>(16)

export default defineEventHandler(async (event): Promise<Blame> => {
  const { dir } = await openRepo(event)
  const at = await openSpec(dir, String(getQuery(event).spec ?? ''))
  const entry = at.path ? await treeEntry(dir, at.commit, at.path) : undefined
  if (entry?.type !== 'blob')
    throw createError({ statusCode: 404, statusMessage: 'No such file' })
  if (entry.size > MAX_BLOB)
    throw createError({ statusCode: 413, statusMessage: 'Too big to blame here' })
  // No --end-of-options: blame then takes the path after -- for a revision. The commit is a full SHA, never an option.
  return blames(`${dir}\0${at.commit}\0${at.path}`, async () => parseBlame(await git(dir, ['blame', '--porcelain', at.commit, '--', at.path], { maxBuffer: 64 * 1024 * 1024 })))
})
