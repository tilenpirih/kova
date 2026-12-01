import { rm } from 'node:fs/promises'

export default defineEventHandler(async event => {
  const { snippet, dir } = openSnippet(event, { edit: true })
  run('DELETE FROM snippets WHERE id = ?', snippet.id)
  await rm(dir, { recursive: true, force: true })
  return { ok: true }
})
