import type { AddressInfo } from 'node:net'
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { connect } from 'node:net'
import { Readable } from 'node:stream'
import { it } from 'node:test'
import { sendStreamed } from '../server/utils/stream.ts'

async function serve(handler: Parameters<typeof createServer>[1]) {
  const server = createServer(handler)
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve))
  return { server, port: (server.address() as AddressInfo).port }
}

it('answers a request that waits for its connection (pipelined: h3\'s sendStream never would)', async () => {
  const hadSocket: Record<string, boolean> = {}
  const { server, port } = await serve((req, res) => {
    hadSocket[req.url!] = !!res.socket
    sendStreamed({ node: { req, res } } as never, Readable.from([`hello ${req.url}\n`]))
  })
  const socket = connect(port, '127.0.0.1')
  socket.end('GET /a HTTP/1.1\r\nHost: x\r\n\r\nGET /b HTTP/1.1\r\nHost: x\r\nConnection: close\r\n\r\n')
  let text = ''
  for await (const chunk of socket)
    text += chunk
  server.close()
  assert.deepEqual(hadSocket, { '/a': true, '/b': false })
  assert.match(text, /hello \/a\n[\s\S]*hello \/b\n/)
})

it('a client that leaves takes the stream with it', async () => {
  const stream = new Readable({ read() {} })
  stream.push('a first part\n')
  const { server, port } = await serve((req, res) => sendStreamed({ node: { req, res } } as never, stream))
  const socket = connect(port, '127.0.0.1')
  socket.write('GET / HTTP/1.1\r\nHost: x\r\n\r\n')
  await new Promise(resolve => socket.once('data', resolve))
  socket.destroy()
  await new Promise(resolve => stream.once('close', resolve))
  server.close()
  assert.equal(stream.destroyed, true)
})
