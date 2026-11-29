import type { H3Event } from 'h3'

/** The repo named by the route's :owner and :repo, or a 404. */
export async function openRepo(event: H3Event) {
  const owner = getRouterParam(event, 'owner') ?? ''
  const name = getRouterParam(event, 'repo') ?? ''
  const dir = repoDir(useRuntimeConfig(event).dataDir, owner, name)
  if (!dir || !await isRepo(dir))
    throw createError({ statusCode: 404, statusMessage: 'Repository not found' })
  return { owner, name, dir }
}

/** A commit's full SHA from a URL's full or short one, or a 404. */
export async function openCommit(dir: string, sha: string) {
  // Hex only, so it can't be an option or a revision expression.
  const full = /^[0-9a-f]{4,64}$/i.test(sha) && (await git(dir, ['rev-parse', '--verify', '--quiet', `${sha}^{commit}`]).catch(() => '')).trim()
  if (!full)
    throw createError({ statusCode: 404, statusMessage: 'Commit not found' })
  return full
}

/** A URL's `<ref>/<path>` resolved, or a 404. The path has no trailing slash. */
export async function openSpec(dir: string, spec: string) {
  const at = await resolveSpec(dir, spec)
  if (!at)
    throw createError({ statusCode: 404, statusMessage: 'Branch, tag or commit not found' })
  return { ...at, path: at.path.replace(/\/+$/, '') }
}
