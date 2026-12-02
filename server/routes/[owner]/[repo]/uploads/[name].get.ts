import { createReadStream } from 'node:fs'
import { stat } from 'node:fs/promises'
import { join } from 'node:path'

/** A picture from an issue or comment, to those who can see the repo. */
export default defineEventHandler(async event => {
  const { repo } = await openRepo(event)
  const name = getRouterParam(event, 'name') ?? ''
  const type = UPLOAD_TYPES[/^[\w-]{16}\.(\w+)$/.exec(name)?.[1] ?? '']
  const path = join(uploadsDir(event, repo.id), name)
  const size = type && (await stat(path).catch(() => null))?.size
  if (!size)
    throw createError({ statusCode: 404, statusMessage: 'No such picture' })
  setHeaders(event, {
    'Content-Type': type,
    'Content-Length': String(size),
    // A name is never reused. Private repos' pictures stay out of shared caches.
    'Cache-Control': `${repo.private ? 'private' : 'public'}, max-age=31536000, immutable`,
    'X-Content-Type-Options': 'nosniff',
    'Content-Security-Policy': 'sandbox',
  })
  return sendStreamed(event, createReadStream(path))
})
