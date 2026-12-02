import type { H3Event } from 'h3'
import type { Readable } from 'node:stream'
import { ServerResponse } from 'node:http'

/**
 * A stream (a file, git's output) as the answer. Not h3's sendStream: that one drops an answer whose connection is
 * still finishing the one before (a keep-alive client asking again just as the last answer goes out, common under
 * load), so the client waits forever and a git process blocks on output no one reads. Node holds such an answer until
 * its turn. Nitro's requests from inside (useFetch during SSR) have no connection at all: those go to h3's.
 * A client that leaves early takes the stream with it: a file closes, git gets EPIPE and stops. Nitro auto-imports
 * sendStream here: test/stream.test.ts runs this file with plain node.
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
    stream.on('error', reject)
    stream.pipe(res)
  })
}
