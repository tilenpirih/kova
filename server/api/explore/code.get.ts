import type { CodeSearch, CodeSearchAll } from '#shared/types/git'

defineRouteMeta({
  openAPI: {
    tags: [
      'Repositories',
    ],
    summary: 'Search the code of every repository you can see',
  },
})

const AT_ONCE = 4
/** No repository is started past this many milliseconds, or once this many have the text: the rest by `next`. */
const BUDGET = 2000
const ENOUGH = 20
const MAX_FILES = 5

/**
 * Code in every repository the caller can see (or `?owner=`'s, its subgroups' too), on their default branches, the last
 * pushed first: `?q=` as in one repository's search, `?from=` the last answer's `next`. Forks are left out: they'd say
 * the same thing again. ponytail: git grep reads them one by one, so a site with hundreds of big ones answers in many
 * steps; an index (zoekt) then.
 */
export default defineEventHandler(async (event): Promise<CodeSearchAll> => {
  const user = requireUser(event)
  const query = getQuery(event)
  const { text, paths } = codeQuery(String(query.q ?? ''))
  if (text.length < 2)
    return { repos: [], searched: 0, total: 0 }
  // Each is a few git processes for up to two seconds: a person's searches, not a script's.
  rateLimit(event, `code:${user.id}`, 60, 1)
  const visible = visibleRepos(user)
  const owner = query.owner ? String(query.owner) : undefined
  const rows = all<{ owner: string, name: string, private: number }>(
    `SELECT o.name AS owner, r.name, r.private FROM repos r JOIN users o ON o.id = r.owner_id
     WHERE ${visible.where} AND r.fork_id IS NULL ${owner ? `AND ${OWNED_BY}` : ''} ORDER BY coalesce(r.pushed_at, r.created_at) DESC, r.id`,
    ...visible.params,
    ...owner ? [owner, owner] : [],
  )

  const start = Math.min(whole(query.from, 0), rows.length)
  const until = Date.now() + BUDGET
  const found: (CodeSearch | undefined)[] = []
  let next = start
  let hits = 0
  async function look() {
    while (next < rows.length && hits < ENOUGH && (Date.now() < until || next === start)) {
      const i = next++
      const dir = repoDir(useRuntimeConfig().dataDir, rows[i]!.owner, rows[i]!.name)
      // An empty one has no branch; one deleted meanwhile no folder.
      const at = dir && await openSpec(dir, '').catch(() => undefined)
      if (!at)
        continue
      const { files, truncated } = await grep(dir, at.commit, text, { paths, perFile: 3, maxBuffer: 64 * 1024, timeout: 5000 }).catch(() => ({ files: [], truncated: false }))
      if (!files.length)
        continue
      hits++
      found[i - start] = { ref: at.ref, files: files.slice(0, MAX_FILES), truncated: truncated || files.length > MAX_FILES }
    }
  }
  await Promise.all(Array.from({ length: AT_ONCE }, look))
  return {
    repos: found.flatMap((f, i) => f ? [{ owner: rows[start + i]!.owner, name: rows[start + i]!.name, private: !!rows[start + i]!.private, ...f }] : []),
    searched: next,
    total: rows.length,
    next: next < rows.length ? next : undefined,
  }
})
