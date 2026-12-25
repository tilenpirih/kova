import type { H3Event } from 'h3'
import type { Server } from 'node:http'
import { Buffer } from 'node:buffer'

/**
 * The most a request's body may be where it's read whole (h3's readBody keeps all of it in memory, however long):
 * someone signed in may commit files as base64 (contents.post.ts), a stranger signs in or asks for an account.
 */
export const MAX_BODY = 40 * 1024 * 1024
export const MAX_STRANGER_BODY = 1024 * 1024

/** An upload nothing came from for this long is given up. */
const STALLED_MS = 5 * 60_000

/**
 * How long a connection may wait for the next request. Longer than the proxy in front keeps one (Caddy two minutes, others
 * 60 to 90 seconds): with Node's own five seconds it now and then sends a comment into one just being closed, a 502.
 */
const IDLE_MS = 125_000

/**
 * Refuses a body over `max` bytes before anything reads it. One that doesn't say its length is read here, and handed on
 * to readBody. What is written to disk as it comes (git, Git LFS, a release's files, artifacts) has limits of its own.
 */
export async function limitBody(event: H3Event, max: number) {
  const req = event.node.req as typeof event.node.req & { body?: Buffer }
  const tooBig = () => createError({ statusCode: 413, message: t('That\'s too big: {max} MB at most', { max: Math.round(max / 1024 / 1024) }) })
  if (Number(getHeader(event, 'content-length')) > max)
    throw tooBig()
  if (req.body || !/\bchunked\b/i.test(String(req.headers['transfer-encoding'] ?? '')))
    return
  const chunks: Buffer[] = []
  let size = 0
  // Not destroyed when it's left early: the answer goes out on the same connection.
  for await (const chunk of req.iterator({ destroyOnReturn: false })) {
    size += chunk.length
    if (size > max)
      throw tooBig()
    chunks.push(chunk)
  }
  req.body = Buffer.concat(chunks)
}

/**
 * Lets a request take as long as it needs to arrive, while it does: Node gives all of it five minutes, which cuts off
 * the first push of a big repository on a slow line. Headers keep their own limit (one minute). And lets the connection
 * wait for the next one.
 */
export function patient(event: H3Event) {
  const { req, res } = event.node
  // None for a request the server makes to itself (event.$fetch).
  const socket = req.socket as typeof req.socket & { server?: Server } | undefined
  if (!socket?.server)
    return
  socket.server.requestTimeout = 0
  socket.server.keepAliveTimeout = IDLE_MS
  if (!Number(req.headers['content-length']) && !req.headers['transfer-encoding'])
    return
  socket.setTimeout(STALLED_MS)
  // Read to its end only after the answer: Node has set how long the connection may idle by then.
  req.once('end', () => res.writableFinished || socket.setTimeout(0))
  // Answered with some of it unread (refused as too big): the rest is let go by, or the next request on this connection
  // is never read. Node does it itself only for a body nothing was read of.
  res.once('finish', () => req.readableEnded || req.unpipe().resume())
}
