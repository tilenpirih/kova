import type { Buffer } from 'node:buffer'
import { randomBytes } from 'node:crypto'
import { createWriteStream } from 'node:fs'
import { mkdir, rename, rm } from 'node:fs/promises'
import { dirname } from 'node:path'
import { Transform } from 'node:stream'
import { pipeline } from 'node:stream/promises'

// ponytail: one fixed cap; a setting if someone ships bigger builds.
const MAX_BYTES = 2 * 1024 ** 3
// A file name, nothing that walks out of a folder or breaks a header (control characters are the point here).
// eslint-disable-next-line no-control-regex
const NAME = /^(?!\.{1,2}$)[^/\\\0-\x1F"]{1,200}$/

/** A file for a release: PUT ?name=<file name>, the file itself as the body, streamed to disk (never all in memory). */
export default defineEventHandler(async event => {
  const { repo, access } = await openRepo(event)
  requireWrite(access)
  const release = one<{ id: number }>('SELECT id FROM releases WHERE id = ? AND repo_id = ?', Number(getRouterParam(event, 'id')), repo.id)
  if (!release)
    throw createError({ statusCode: 404, statusMessage: 'No such release' })
  const name = String(getQuery(event).name ?? '').trim()
  if (!NAME.test(name))
    throw createError({ statusCode: 400, statusMessage: 'That can\'t be a file\'s name' })
  if (one('SELECT 1 FROM release_assets WHERE release_id = ? AND name = ?', release.id, name))
    throw createError({ statusCode: 409, statusMessage: `${name} is there already` })
  if (Number(getHeader(event, 'content-length')) > MAX_BYTES)
    throw createError({ statusCode: 413, statusMessage: 'A file can be 2 GB at most' })

  // Written beside where it goes, then moved there once it has an id.
  const temp = `${assetPath(event, repo.id, 0)}.${randomBytes(8).toString('hex')}`
  await mkdir(dirname(temp), { recursive: true })
  let size = 0
  const count = new Transform({
    transform(chunk: Buffer, _, done) {
      size += chunk.length
      done(size > MAX_BYTES ? createError({ statusCode: 413, statusMessage: 'A file can be 2 GB at most' }) : null, chunk)
    },
  })
  try {
    await pipeline(event.node.req, count, createWriteStream(temp))
    const id = insert('INSERT INTO release_assets (release_id, name, size) VALUES (?, ?, ?)', release.id, name, size)
    await rename(temp, assetPath(event, repo.id, id))
    return { id, name, size }
  }
  catch (error) {
    await rm(temp, { force: true })
    throw error
  }
})
