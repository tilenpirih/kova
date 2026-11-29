/** Every file path at `?commit=<sha>` (for the file tree), or at `?ref=` (a branch or tag; empty: the default branch). */
export default defineEventHandler(async event => {
  const { dir } = await openRepo(event)
  const query = getQuery(event)
  let commit = String(query.commit ?? '')
  if (query.ref !== undefined) {
    const spec = String(query.ref) || await defaultBranch(dir, await listRefs(dir))
    if (!spec)
      return []
    commit = (await openSpec(dir, spec)).commit
  }
  else if (!/^[0-9a-f]{40,64}$/.test(commit)) {
    throw createError({ statusCode: 400, statusMessage: 'commit must be a full SHA' })
  }
  // ponytail: the whole repo at once (a 100k-file repo is ~5 MB of JSON); load per directory if that gets too slow.
  const out = await git(dir, ['ls-tree', '-r', '-z', '--name-only', commit], { maxBuffer: 64 * 1024 * 1024 }).catch(() => null)
  if (out == null)
    throw createError({ statusCode: 404, statusMessage: 'Commit not found' })
  // A commit's files never change; a branch's do.
  if (query.ref === undefined)
    setHeader(event, 'Cache-Control', 'private, max-age=31536000, immutable')
  return out.split('\0').filter(Boolean)
})
