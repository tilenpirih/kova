import type { Buffer } from 'node:buffer'
import { randomBytes } from 'node:crypto'
import { createWriteStream } from 'node:fs'
import { mkdir, rename, rm } from 'node:fs/promises'
import { dirname } from 'node:path'
import { Transform } from 'node:stream'
import { pipeline } from 'node:stream/promises'

/** A file for a release: PUT ?name=<file name>, the file itself as the body, streamed to disk (never all in memory). */
export default defineEventHandler(async event => {
  const { repo, access } = await openRepo(event)
  requireWrite(access)
  const release = one<{ id: number }>('SELECT id FROM releases WHERE id = ? AND repo_id = ?', Number(getRouterParam(event, 'id')), repo.id)
  if (!release)
    throw createError({ statusCode: 404, message: t('No such release') })
  const name = String(getQuery(event).name ?? '').trim()
  if (!ASSET_NAME.test(name))
    throw createError({ statusCode: 400, message: t('That can\'t be a file\'s name') })
  if (one('SELECT 1 FROM release_assets WHERE release_id = ? AND name = ?', release.id, name))
    throw createError({ statusCode: 409, message: t('{name} is there already', { name }) })
  if (Number(getHeader(event, 'content-length')) > MAX_ASSET_BYTES)
    throw createError({ statusCode: 413, message: t('A file can be 2 GB at most') })

  // Written beside where it goes, then moved there once it has an id.
  const temp = `${assetPath(repo.id, 0)}.${randomBytes(8).toString('hex')}`
  await mkdir(dirname(temp), { recursive: true })
  let size = 0
  const count = new Transform({
    transform(chunk: Buffer, _, done) {
      size += chunk.length
      done(size > MAX_ASSET_BYTES ? createError({ statusCode: 413, message: t('A file can be 2 GB at most') }) : null, chunk)
    },
  })
  try {
    await pipeline(event.node.req, count, createWriteStream(temp))
    // Nothing if the same name came in meanwhile: an upload may take minutes.
    const id = one<{ id: number }>('INSERT INTO release_assets (release_id, name, size) VALUES (?, ?, ?) ON CONFLICT DO NOTHING RETURNING id', release.id, name, size)?.id
    if (!id)
      throw createError({ statusCode: 409, message: t('{name} is there already', { name }) })
    await rename(temp, assetPath(repo.id, id))
    return { id, name, size }
  }
  catch (error) {
    await rm(temp, { force: true })
    throw error
  }
})
