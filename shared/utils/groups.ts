// Subgroups (GitLab's): an organization inside another, named by its whole path (`acme/platform`), so a repo in it is
// `acme/platform/api` in URLs, clone addresses and on disk (repos/acme/platform/api.git). A path is read left to
// right: everything before the repo is its owner, and the first of the repo's own words (`issues`, `tree` …) ends it.
// So below the top level, no subgroup and no repo may be named after one of these words.

/**
 * The first part of a repo's pages (app/pages/[owner]/[repo]). Server routes (raw, archive, uploads …) aren't here:
 * the server finds the subgroup in such a path by its name (groupRoute), and the pages' router never sees them, so a
 * subgroup may be called "archive".
 */
export const REPO_WORDS = ['actions', 'blame', 'blob', 'board', 'branches', 'commit', 'commits', 'compare', 'edit', 'insights', 'issues', 'milestones', 'pull', 'pulls', 'releases', 'search', 'settings', 'tags', 'time', 'tree', 'wiki']
/** An organization's API routes after its name (server/api/owners/[owner]). */
export const OWNER_WORDS = ['actions', 'board', 'members', 'pins', 'teams', 'tokens', 'transfer']

const WORDS = new Set([...REPO_WORDS, ...OWNER_WORDS])

/** Whether a subgroup, or a repo in one, may not take this name. */
export const reservedInGroup = (name: string) => WORDS.has(name.toLowerCase())

// A segment that isn't one of the words. Case-insensitive, as the router matches (and the names are reserved so).
const notWord = `(?!(?:${[...WORDS].join('|')})(?:/|$))`

/**
 * The router's `:owner`: one segment (any repo name follows), or several when neither the later ones nor the repo
 * after them is one of the words. Lazy, so `/acme/api/tree/x` stays acme's repo api. Never `api` (no one may take
 * that name): an API path no handler has falls through to the pages, and as a repo's it would fetch an even longer
 * one, and so on.
 */
export const OWNER_PATTERN = `(?!api(?:/|$))[^/]+(?:(?:/${notWord}[^/]+)+(?=/${notWord}[^/]))??`

/** The router's `:owner` param with OWNER_PATTERN: vue-router ends a param's pattern at the first unescaped `)`. */
export const ownerParam = () => `:owner(${OWNER_PATTERN.replace(/\)/g, '\\)')})`

// Server routes that take an owner and a repo; the rest of `/<owner>/<repo>/…` are pages, which the router reads.
const SERVER_ROUTE = /^(?:raw|archive|uploads|actions\/workflows|commits\.atom|releases\.atom|releases\/download|wiki-files|info\/lfs)(?:\/|$)/

/**
 * A request path with a subgroup's name as one encoded segment (`/api/repos/acme%2Fplatform/api/issues`), so the
 * server's `[owner]` routes match it; undefined when nothing changes. `isGroup` says which names are subgroups.
 * The longest one wins, though a repo and a subgroup in the same place never share a name.
 */
export function groupRoute(path: string, isGroup: (names: string[]) => string | undefined) {
  const [base = '', query] = path.split(/\?(.*)/s)
  const api = /^\/api\/(repos|owners)\//.exec(base)
  if (!api && base.startsWith('/api/'))
    return
  const prefix = api?.[0] ?? '/'
  const parts = base.slice(prefix.length).split('/')
  // Where a subgroup could end (two segments at least): anywhere in an owner's API; else a repo follows it, and
  // outside the API a server route follows that.
  const ends = parts.map((_, i) => i + 1).filter(n => n >= 2
    && (api?.[1] === 'owners' || (n < parts.length && (!!api || SERVER_ROUTE.test(parts.slice(n + 1).join('/'))))))
  const group = ends.length ? isGroup(ends.map(n => parts.slice(0, n).join('/'))) : undefined
  if (!group)
    return
  const rest = parts.slice(group.split('/').length)
  return `${prefix}${encodeURIComponent(group)}${rest.length ? `/${rest.join('/')}` : ''}${query === undefined ? '' : `?${query}`}`
}
