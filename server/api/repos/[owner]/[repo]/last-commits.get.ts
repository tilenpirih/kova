/**
 * The last commit to change each file and folder in `?path=` at `?commit=<sha>`, by name: what the code page's listing
 * shows beside each, loaded after the page (a folder's history can take git a moment) and kept per commit.
 */
export default defineEventHandler(async event => {
  const { dir } = await openRepo(event)
  const query = getQuery(event)
  const commit = String(query.commit ?? '')
  const path = String(query.path ?? '').replace(/^\/+|\/+$/g, '')
  if (!/^[0-9a-f]{40,64}$/.test(commit))
    throw createError({ statusCode: 400, statusMessage: 'commit must be a full SHA' })
  const entries = await git(dir, ['ls-tree', '-z', '--name-only', path ? `${commit}:${path}` : commit]).catch(() => null)
  if (entries === null)
    throw createError({ statusCode: 404, statusMessage: 'No such folder' })
  // Which folder it's for: the page may have moved on to another by the time this comes back.
  return { commit, path, entries: await lastCommits(dir, commit, path, entries.split('\0').filter(Boolean)) }
})
