import type { CodeSearch } from '#shared/types/git'

const MAX_FILES = 100

/** Lines containing `?q=` (any case; codeQuery's `path:` words say where) at `?ref=`, at most five a file. */
export default defineEventHandler(async (event): Promise<CodeSearch> => {
  const { dir } = await openRepo(event)
  const query = getQuery(event)
  const at = await openSpec(dir, String(query.ref ?? ''))
  const { text, paths } = codeQuery(String(query.q ?? ''))
  if (text.length < 2)
    return { ref: at.ref, files: [], truncated: false }
  const { files, truncated } = await grep(dir, at.commit, text, { paths })
  return { ref: at.ref, files: files.slice(0, MAX_FILES), truncated: truncated || files.length > MAX_FILES }
})
