/** Changes a snippet: its title, text, who sees it, and its files (the whole set: one left out is deleted). */
export default defineEventHandler(async event => {
  const user = requireUser(event)
  const { snippet, dir } = openSnippet(event, { edit: true })
  const input = await readValidatedBody(event, snippetBody.parse)
  await saveSnippetFiles(dir, input.files, `Update ${input.title}`, user) // i18n: a commit message, in the repository's words, not the reader's
  run(
    'UPDATE snippets SET title = ?, description = ?, private = ?, files = ?, updated_at = ? WHERE id = ?',
    input.title,
    input.description,
    Number(input.private),
    input.files.map(f => f.name).join('\n'),
    now(),
    snippet.id,
  )
  return { ok: true }
})
