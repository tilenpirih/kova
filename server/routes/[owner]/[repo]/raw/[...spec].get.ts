/** A file's bytes, `/owner/repo/raw/<ref>/<path>`; `?download` saves it instead. */
export default defineEventHandler(async event => {
  const { dir } = await openRepo(event)
  const at = await openSpec(dir, getRouterParam(event, 'spec', { decode: true }) ?? '')
  return sendBlob(event, dir, at.commit, at.path)
})
