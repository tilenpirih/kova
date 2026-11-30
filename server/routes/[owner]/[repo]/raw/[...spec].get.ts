import { createReadStream } from 'node:fs'

const IMAGES: Record<string, string> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
  avif: 'image/avif',
  svg: 'image/svg+xml',
  ico: 'image/x-icon',
  bmp: 'image/bmp',
}

/** A file's bytes, `/owner/repo/raw/<ref>/<path>`; `?download` saves it instead. */
export default defineEventHandler(async event => {
  const { dir } = await openRepo(event)
  const at = await openSpec(dir, getRouterParam(event, 'spec', { decode: true }) ?? '')
  const entry = at.path ? await treeEntry(dir, at.commit, at.path) : undefined
  if (entry?.type !== 'blob')
    throw createError({ statusCode: 404, statusMessage: 'No such file' })
  const name = at.path.split('/').pop()!
  // A Git LFS pointer: the file it stands for, when this server has it.
  const lfs = entry.size <= LFS_POINTER_MAX ? await lfsObjectFor(dir, await gitRaw(dir, ['cat-file', 'blob', entry.sha])) : undefined
  setHeaders(event, {
    // Anything but an image as text: a repo's HTML never renders as a page of this site.
    'Content-Type': IMAGES[name.split('.').pop()!.toLowerCase()] ?? 'text/plain; charset=utf-8',
    'Content-Length': String(lfs?.size ?? entry.size),
    // Nor does an SVG opened on its own run scripts here.
    'Content-Security-Policy': 'sandbox',
    'X-Content-Type-Options': 'nosniff',
    ...(getQuery(event).download !== undefined && { 'Content-Disposition': `attachment; filename*=UTF-8''${encodeURIComponent(name)}` }),
  })
  return sendStream(event, lfs ? createReadStream(lfs.file) : gitStream(dir, ['cat-file', 'blob', entry.sha]))
})
