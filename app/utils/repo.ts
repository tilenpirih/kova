/** A link into a repo, each segment encoded and slashes kept: repoPath('tilko', 'tim', 'blob', 'feature/x', 'src/a.ts'). */
export function repoPath(owner: string, name: string, ...parts: (string | undefined)[]) {
  return `/${[owner, name, ...parts].filter(Boolean).join('/').split('/').map(encodeURIComponent).join('/')}`
}

/** The page that compares two branches and opens a pull request: what `head` would bring into `base`. */
export const comparePath = (owner: string, name: string, base: string, head: string) => repoPath(owner, name, 'compare', `${base}...${head}`)

/**
 * A click on a plain `<a href>` inside a long list, through the router: one handler on the list instead of a NuxtLink
 * per row, which costs the server more to render than the rest of the page (a folder of 563, a blame of 300 hunks).
 * A modified or middle click still opens a new tab.
 */
export function followLink(e: MouseEvent) {
  const a = (e.target as Element).closest('a')
  if (!a?.getAttribute('href')?.startsWith('/') || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey)
    return
  e.preventDefault()
  navigateTo(a.getAttribute('href')!)
}

/** A pull request's head as people read it: its branch, or owner:branch when it's on a fork. */
export const pullHead = (pull: { head: string, headOwner: string | null }) => pull.headOwner ? `${pull.headOwner}:${pull.head}` : pull.head

/** Where a pull request's head branch is browsed: this repo, the fork it's on, or nowhere once that fork is gone. */
export function pullHeadPath(owner: string, name: string, pull: { head: string, headOwner: string | null, headRepo: string | null }) {
  // An imported pull request from a fork elsewhere is named owner:branch, with no branch here to show.
  if (!pull.headOwner)
    return pull.head.includes(':') ? undefined : repoPath(owner, name, 'tree', pull.head)
  if (!pull.headRepo)
    return undefined
  // An owner's name may be a path (acme/platform): the repo is the last part.
  const at = pull.headRepo.lastIndexOf('/')
  return repoPath(pull.headRepo.slice(0, at), pull.headRepo.slice(at + 1), 'tree', pull.head)
}

/** The key of a repo's own data ([repo].vue): `refreshNuxtData(repoKey(…))` when what its header or tabs show changed. */
export const repoKey = (owner: string, name: string) => `repo:${owner}/${name}`.toLowerCase()

/** A file the browser can show as a picture. */
export const isPicture = (path: string) => /\.(?:png|jpe?g|gif|webp|avif|svg|ico|bmp)$/i.test(path)

/** That picture as it is at a commit, from the repo's raw files. */
export const pictureUrl = (owner: string, name: string, sha: string | null | undefined, path: string) => sha ? repoPath(owner, name, 'raw', sha, path) : undefined
