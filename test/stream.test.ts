import type { AddressInfo } from 'node:net'
import assert from 'node:assert/strict'
import { createReadStream } from 'node:fs'
import { createServer } from 'node:http'
import { connect } from 'node:net'
import { Readable } from 'node:stream'
import { it } from 'node:test'
import { partOf, rangeOf, sendRanged, sendStreamed } from '../server/utils/stream.ts'

// h3's, which Nitro imports by itself.
Object.assign(globalThis, { createError: (input: object) => Object.assign(new Error('refused'), input) })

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

it('a stream that fails: an error before the first byte, a dropped connection after it', async () => {
  const errors: { statusCode?: number, handled: boolean }[] = []
  const { server, port } = await serve((req, res) => {
    const event = { node: { req, res }, _handled: false }
    res.setHeader('Content-Length', '1000')
    const stream = req.url === '/gone' ? createReadStream('/nowhere/at/all') : new Readable({ read() {} })
    sendStreamed(event as never, stream).catch(error => {
      errors.push({ statusCode: error.statusCode, handled: event._handled })
      res.statusCode = error.statusCode
      res.end('sorry')
    })
    if (req.url === '/half') {
      stream.push('half of it')
      setTimeout(() => stream.destroy(new Error('disk')), 20)
    }
  })
  const gone = await fetch(`http://127.0.0.1:${port}/gone`)
  assert.deepEqual([gone.status, await gone.text()], [404, 'sorry'])
  assert.deepEqual(errors, [{ statusCode: 404, handled: false }])
  await assert.rejects(fetch(`http://127.0.0.1:${port}/half`).then(r => r.text()))
  server.close()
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

it('a range: the part asked for, the last bytes, what lies past the end, and none', () => {
  assert.deepEqual(rangeOf('bytes=0-99', 1000), { start: 0, end: 99 })
  assert.deepEqual(rangeOf('bytes=900-', 1000), { start: 900, end: 999 })
  assert.deepEqual(rangeOf('bytes=900-5000', 1000), { start: 900, end: 999 })
  assert.deepEqual(rangeOf('bytes=-100', 1000), { start: 900, end: 999 })
  assert.deepEqual(rangeOf('bytes=-5000', 1000), { start: 0, end: 999 })
  assert.equal(rangeOf('bytes=1000-', 1000), null)
  assert.equal(rangeOf('bytes=-0', 1000), null)
  for (const header of [undefined, '', 'bytes=', 'bytes=-', 'bytes=0-1,5-6', 'lines=1-2'])
    assert.equal(rangeOf(header, 1000), undefined)
  assert.equal(rangeOf('bytes=0-', 0), undefined)
})

it('sends a part of a file or all of it, and nothing to who has it', async () => {
  const text = 'abcdefghij'.repeat(100)
  // In uneven pieces, as git gives them.
  const pieces = () => Readable.from([text.slice(0, 7), text.slice(7, 512), text.slice(512)].map(s => new TextEncoder().encode(s)))
  const { server, port } = await serve((req, res) => {
    sendRanged({ node: { req, res } } as never, text.length, 'v1', range => range ? Readable.from(partOf(pieces() as never, range)) : pieces())
  })
  const ask = async (headers: Record<string, string>) => {
    const r = await fetch(`http://127.0.0.1:${port}/`, { headers })
    return { status: r.status, body: await r.text(), range: r.headers.get('content-range') }
  }
  assert.deepEqual(await ask({}), { status: 200, body: text, range: null })
  assert.deepEqual(await ask({ range: 'bytes=5-9' }), { status: 206, body: 'fghij', range: 'bytes 5-9/1000' })
  assert.deepEqual(await ask({ range: 'bytes=500-' }), { status: 206, body: text.slice(500), range: 'bytes 500-999/1000' })
  assert.deepEqual(await ask({ 'range': 'bytes=500-', 'if-range': '"v0"' }), { status: 200, body: text, range: null })
  assert.deepEqual(await ask({ range: 'bytes=1000-' }), { status: 416, body: '', range: 'bytes */1000' })
  assert.equal((await ask({ 'if-none-match': 'W/"v1"' })).status, 304)
  server.close()
})
