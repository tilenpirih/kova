const FORMATS = { 'zip': 'application/zip', 'tar.gz': 'application/gzip' }

/** A branch, tag or commit as a download: /owner/repo/archive/<ref>.zip or .tar.gz, everything in <repo>-<ref>/. */
export default defineEventHandler(async event => {
  const { dir, name } = await openRepo(event)
  const spec = getRouterParam(event, 'spec', { decode: true }) ?? ''
  const format = (Object.keys(FORMATS) as (keyof typeof FORMATS)[]).find(f => spec.endsWith(`.${f}`))
  const at = format && await resolveSpec(dir, spec.slice(0, -format.length - 1))
  // The whole spec is the ref: no path inside it.
  if (!format || !at || at.path)
    throw createError({ statusCode: 404, statusMessage: 'No such branch, tag or commit' })
  const folder = `${name}-${at.ref.replace(/\//g, '-')}`
  setHeaders(event, {
    'Content-Type': FORMATS[format],
    'Content-Disposition': `attachment; filename*=UTF-8''${encodeURIComponent(`${folder}.${format}`)}`,
  })
  // The commit is a full SHA, so it can't be read as an option.
  return sendStreamed(event, gitStream(dir, ['archive', `--format=${format}`, `--prefix=${folder}/`, at.commit]))
})
