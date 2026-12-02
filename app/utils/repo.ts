/** A link into a repo, each segment encoded and slashes kept: repoPath('tilko', 'tim', 'blob', 'feature/x', 'src/a.ts'). */
export function repoPath(owner: string, name: string, ...parts: (string | undefined)[]) {
  return `/${[owner, name, ...parts].filter(Boolean).join('/').split('/').map(encodeURIComponent).join('/')}`
}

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
