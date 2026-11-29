/** A link into a repo, each segment encoded and slashes kept: repoPath('tilko', 'tim', 'blob', 'feature/x', 'src/a.ts'). */
export function repoPath(owner: string, name: string, ...parts: (string | undefined)[]) {
  return `/${[owner, name, ...parts].filter(Boolean).join('/').split('/').map(encodeURIComponent).join('/')}`
}
