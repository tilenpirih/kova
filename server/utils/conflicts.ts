import { isUtf8 } from 'node:buffer'

/**
 * A pull request's conflicts, to resolve in the browser as GitHub does: its base merged into its head (ours = head),
 * and of each conflicting path, the text with conflict markers. Paths that aren't such text (binary, deleted on one
 * side, or in an encoding a browser would write back as another) are `others`: those are for a local merge.
 */
export async function pullConflicts(dir: string, headSha: string, baseSha: string) {
  const merged = await mergeTree(dir, headSha, baseSha)
  const files: { path: string, contents: string }[] = []
  const others: string[] = []
  for (const path of merged.conflicts) {
    // The marked tree's SHA first: never read as an option.
    const raw = await gitRaw(dir, ['cat-file', 'blob', `${merged.marked}:${path}`]).catch(() => null)
    const text = raw && !raw.includes(0) && isUtf8(raw) ? raw.toString() : null
    if (text !== null && CONFLICT_MARKER.test(text))
      files.push({ path, contents: text })
    else
      others.push(path)
  }
  return { marked: merged.marked ?? null, files, others }
}
