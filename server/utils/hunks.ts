/** What `git diff -U0` changed in a file: each hunk's old and new start and length. */
export interface Hunk { oldStart: number, oldCount: number, newStart: number, newCount: number }

/** The hunks of a one-file `git diff -U0`; null for a binary file, where lines don't apply. */
export function parseHunks(diff: string): Hunk[] | null {
  if (/^Binary files /m.test(diff))
    return null
  return [...diff.matchAll(/^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/gm)].map(m => ({
    oldStart: Number(m[1]),
    oldCount: m[2] === undefined ? 1 : Number(m[2]),
    newStart: Number(m[3]),
    newCount: m[4] === undefined ? 1 : Number(m[4]),
  }))
}

/**
 * Where lines `from` to `to` of the old file are in the new one, or null if the diff changed any of them (or put
 * lines between them): GitHub's "outdated". With -U0 a hunk that only adds comes after its oldStart.
 */
export function moveLines(hunks: Hunk[], from: number, to: number): [number, number] | null {
  let shift = 0
  for (const h of hunks) {
    const last = h.oldCount ? h.oldStart + h.oldCount - 1 : h.oldStart
    if (h.oldCount ? h.oldStart <= to && last >= from : h.oldStart >= from && h.oldStart < to)
      return null
    if (last < from)
      shift += h.newCount - h.oldCount
  }
  return [from + shift, to + shift]
}

/**
 * Whether two `git diff --full-index` patches make the same change: compared without where their lines are and, for
 * text, without the blobs' names, so a base that moved on elsewhere in the files leaves it the same.
 */
export function samePatch(a: string, b: string) {
  // Lines of the files start with a space, + or -, so none of theirs is taken for one of git's.
  const change = (patch: string) => patch.replace(/^@@ .*$/gm, '@@').replace(/^index .*\n(?!Binary files )/gm, '')
  return change(a) === change(b)
}
