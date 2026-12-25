import type { H3Event } from 'h3'
import type { Buffer } from 'node:buffer'
import type { Readable } from 'node:stream'
import { createReadStream } from 'node:fs'
import { stat } from 'node:fs/promises'
import { ServerResponse } from 'node:http'

/**
 * A stream (a file, git's output) as the answer. Not h3's sendStream: that one drops an answer whose connection is
 * still finishing the one before (a keep-alive client asking again just as the last answer goes out, common under
 * load), so the client waits forever and a git process blocks on output no one reads. Node holds such an answer until
 * its turn. Nitro's requests from inside (useFetch during SSR) have no connection at all: those go to h3's.
 * A client that leaves early takes the stream with it: a file closes, git gets EPIPE and stops. A stream that fails
 * before its first byte (the file is gone) is an error like any other; later, all that's left is to hang up, so the
 * client knows it hasn't got it all. Nitro auto-imports sendStream and createError here: test/stream.test.ts runs this
 * file with plain node.
 */
export function sendStreamed(event: H3Event, stream: Readable) {
  const res = event.node.res
  if (!(res instanceof ServerResponse))
    return sendStream(event, stream)
  event._handled = true
  return new Promise<void>((resolve, reject) => {
    res.on('close', () => {
      if (!res.writableFinished)
        stream.destroy()
      resolve()
    })
    stream.on('error', (error: NodeJS.ErrnoException) => {
      if (res.headersSent)
        return res.destroy()
      // The error's own answer: not this file's length, name or a year in the cache.
      for (const name of ['content-length', 'content-range', 'accept-ranges', 'etag', 'content-type', 'content-disposition', 'content-security-policy', 'cache-control'])
        res.removeHeader(name)
      event._handled = false
      reject(error.code === 'ENOENT' ? createError({ statusCode: 404, message: 'Not found' }) : error) // i18n: for API clients; a page words its own
    })
    stream.pipe(res)
  })
}

export interface ByteRange { start: number, end: number }

/**
 * The one part of `size` bytes a `Range` header asks for; undefined for the whole (none asked for, or several, which
 * nothing here needs), null when it lies past the end.
 */
export function rangeOf(header: string | undefined, size: number): ByteRange | null | undefined {
  const [, from, to] = /^bytes=(\d*)-(\d*)$/.exec(header ?? '') ?? []
  if ((!from && !to) || !size)
    return
  // "-500": the last 500.
  const start = from ? Number(from) : Math.max(0, size - Number(to))
  const end = from && to ? Math.min(Number(to), size - 1) : size - 1
  return start > end ? null : { start, end }
}

/**
 * `size` bytes as the answer, or the part of them that's asked for: a download that broke off goes on from there
 * (browsers, curl -C -, git-lfs), and a video can be skipped through. `tag`: what changes when they do, so a browser
 * that has them isn't sent them again. `open` gives the bytes, or a range of them.
 */
export function sendRanged(event: H3Event, size: number, tag: string, open: (range?: ByteRange) => Readable) {
  const { req, res } = event.node
  const etag = `"${tag}"`
  const bare = (status: number) => {
    res.statusCode = status
    event._handled = true
    res.end()
  }
  res.setHeader('ETag', etag)
  res.setHeader('Accept-Ranges', 'bytes')
  if (req.headers['if-none-match']?.split(',').some(t => t.trim().replace(/^W\//, '') === etag))
    return bare(304)
  // Part of a file that changed since the first part came: all of the new one.
  const range = [undefined, etag].includes(req.headers['if-range'] as string | undefined) ? rangeOf(req.headers.range, size) : undefined
  if (range === null) {
    res.setHeader('Content-Range', `bytes */${size}`)
    return bare(416)
  }
  if (range) {
    res.statusCode = 206
    res.setHeader('Content-Range', `bytes ${range.start}-${range.end}/${size}`)
  }
  res.setHeader('Content-Length', String(range ? range.end - range.start + 1 : size))
  return sendStreamed(event, open(range))
}

/** A file on disk, as sendRanged sends it. */
export async function sendFile(event: H3Event, path: string, tag: string) {
  const size = await stat(path).then(s => s.size, () => undefined)
  if (size === undefined)
    throw createError({ statusCode: 404, message: 'Not found' }) // i18n: for API clients; a page words its own
  return sendRanged(event, size, tag, range => createReadStream(path, range))
}

/** A part of a stream that can only be read from its start (git's output). */
export async function* partOf(stream: Readable, { start, end }: ByteRange) {
  let at = 0
  for await (const chunk of stream as AsyncIterable<Buffer>) {
    const [from, to] = [Math.max(0, start - at), end + 1 - at]
    if (from < chunk.length)
      yield chunk.subarray(from, to)
    at += chunk.length
    if (at > end)
      return
  }
}
