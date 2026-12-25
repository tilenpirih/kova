import { join } from 'node:path'

/** A picture or video from an issue or comment, to those who can see the repo. */
export default defineEventHandler(async event => {
  const { repo } = await openRepo(event)
  const name = getRouterParam(event, 'name') ?? ''
  const type = UPLOAD_TYPES[/^[\w-]{16}\.(\w+)$/.exec(name)?.[1] ?? '']
  if (!type)
    throw createError({ statusCode: 404, message: t('No such picture') })
  setHeaders(event, {
    'Content-Type': type,
    // A name is never reused. Private repos' pictures stay out of shared caches.
    'Cache-Control': `${repo.private ? 'private' : 'public'}, max-age=31536000, immutable`,
    'X-Content-Type-Options': 'nosniff',
    'Content-Security-Policy': 'sandbox',
  })
  return sendFile(event, join(uploadsDir(repo.id), name), name)
})
