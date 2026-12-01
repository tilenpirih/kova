/** A snippet's file as it is, at /snippets/<id>/raw/<name>: as text (or a picture), never as a page of this site. */
export default defineEventHandler(async event => {
  const { dir } = openSnippet(event)
  const head = (await git(dir, ['rev-parse', '--verify', '--quiet', 'refs/heads/main']).catch(() => '')).trim()
  if (!head)
    throw createError({ statusCode: 404, statusMessage: 'No such file' })
  return sendBlob(event, dir, head, getRouterParam(event, 'name', { decode: true }) ?? '')
})
