/** A pull request's conflicts (pullConflicts), at its head and base now, and whether the viewer may resolve them. */
export default defineEventHandler(async event => {
  const { pull, context, dir, repo, access } = await openPull(event)
  const detail = await pullDetail(context)
  const base = { head: headLabel(pull), base: pull.base, headSha: detail.headSha, baseSha: detail.baseSha }
  if (detail.state !== 'conflicts' || !detail.headSha || !detail.baseSha)
    return { ...base, files: [], others: [], canResolve: false }
  const { files, others } = await pullConflicts(dir, detail.headSha, detail.baseSha)
  // A fork's branch is its owner's: resolved there, and pushed.
  return { ...base, files, others, canResolve: !pull.headOwner && canPushTo(repo.id, access, pull.head) }
})
