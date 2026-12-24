// ponytail: past this the page says the diff is too big; per-file patches on demand if big commits matter.
const MAX_PATCH = 8 * 1024 * 1024

/** A commit's diff as `git show` prints it (null when it's too big to show), and which of its files a program wrote. */
export default defineEventHandler(async event => {
  const { dir } = await openRepo(event)
  const sha = await openCommit(dir, getRouterParam(event, 'sha') ?? '')
  // A merge against its first parent: what it brought into the branch.
  const [patch, generated] = await Promise.all([
    git(dir, ['show', '--format=', '--patch', '--find-renames', '--diff-merges=first-parent', '--no-color', '--no-ext-diff', '--no-textconv', ...spaceArgs(event), sha], { maxBuffer: MAX_PATCH })
      .catch((error: { code?: string }) => {
        if (error.code === 'ERR_CHILD_PROCESS_STDIO_MAXBUFFER')
          return null
        throw error
      }),
    generatedFiles(dir, sha, ['show', '--format=', '--diff-merges=first-parent', sha]),
  ])
  // A commit's diff never changes.
  setHeader(event, 'Cache-Control', 'private, max-age=31536000, immutable')
  return { patch, generated }
})
