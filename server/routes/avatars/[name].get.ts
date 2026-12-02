import { createReadStream } from 'node:fs'
import { join } from 'node:path'

const TYPES: Record<string, string> = { webp: 'image/webp', png: 'image/png', jpg: 'image/jpeg' }

/** A user's profile picture: /avatars/<name>?v=<version>. */
export default defineEventHandler(event => {
  const row = one<{ id: number, avatar: string | null }>(`SELECT id, avatar FROM users WHERE kind = 'user' AND name = ?`, getRouterParam(event, 'name') ?? '')
  const [ext, version] = row?.avatar?.split(':') ?? []
  if (!row || !ext || !TYPES[ext])
    throw createError({ statusCode: 404, statusMessage: 'No picture' })
  setHeaders(event, {
    'Content-Type': TYPES[ext],
    // The URL carries the version: a new picture gets a new URL.
    'Cache-Control': getQuery(event).v === version ? 'public, max-age=31536000, immutable' : 'no-cache',
    'X-Content-Type-Options': 'nosniff',
  })
  return sendStreamed(event, createReadStream(join(useRuntimeConfig(event).dataDir, 'uploads', 'avatars', `${row.id}.${ext}`)))
})
