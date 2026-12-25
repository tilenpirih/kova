import type { LookupAddress, LookupOptions } from 'node:dns'
import { lookup } from 'node:dns/promises'
import { request as http } from 'node:http'
import { request as https } from 'node:https'
import { BlockList, isIP } from 'node:net'
import { Readable } from 'node:stream'

// Requests to addresses people give (webhooks, imports, mirrors, push services). Only what an admin set may reach this
// machine or its network; for anyone else each connection goes to an address checked as it's made, not to whatever the
// name says a moment later (DNS rebinding). No Nitro auto-imports: tests run it with plain node.

// Loopback, private, link-local (cloud metadata), carrier-grade NAT, unspecified.
const INTERNAL = new BlockList()
for (const [net, prefix] of [['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12], ['192.168.0.0', 16]] as const)
  INTERNAL.addSubnet(net, prefix, 'ipv4')
for (const [net, prefix] of [['::', 128], ['::1', 128], ['fc00::', 7], ['fe80::', 10]] as const)
  INTERNAL.addSubnet(net, prefix, 'ipv6')
// Nobody's address on the internet either: documentation, benchmarks, multicast, reserved; and IPv6 that carries an IPv4
// address inside (NAT64, 6to4, the old ::a.b.c.d), which could be an internal one.
const RESERVED = new BlockList()
for (const [net, prefix] of [['192.0.0.0', 24], ['192.0.2.0', 24], ['198.18.0.0', 15], ['198.51.100.0', 24], ['203.0.113.0', 24], ['224.0.0.0', 4], ['240.0.0.0', 4]] as const)
  RESERVED.addSubnet(net, prefix, 'ipv4')
for (const [net, prefix] of [['::', 96], ['64:ff9b::', 96], ['64:ff9b:1::', 48], ['100::', 64], ['2001:db8::', 32], ['2002::', 16], ['ff00::', 8]] as const)
  RESERVED.addSubnet(net, prefix, 'ipv6')

/** An address on this machine or its network (loopback, private, link-local). */
export function isInternalAddress(address: string) {
  const v4 = address.replace(/^::ffff:/i, '')
  if (isIP(v4) === 4)
    return INTERNAL.check(v4, 'ipv4')
  return isIP(address) === 6 && INTERNAL.check(address, 'ipv6')
}

const isPublicAddress = (address: string) => !isInternalAddress(address) && !RESERVED.check(address, isIP(address) === 4 ? 'ipv4' : 'ipv6')

/** The addresses of a host name (or the one it is), if every one is on the internet; else none. */
export async function publicAddresses(host: string) {
  const name = host.replace(/^\[|\]$/g, '')
  const addresses = isIP(name) ? [name] : (await lookup(name, { all: true }).catch(() => [])).map(a => a.address)
  return addresses.every(isPublicAddress) ? addresses : []
}

/** Whether a host is on the internet, not this machine or its network: for saying no when an address is given. */
export const isPublicHost = async (host: string) => (await publicAddresses(host)).length > 0

/** node's `lookup` for a connection, answering only with addresses on the internet. */
function publicLookup(host: string, options: LookupOptions, done: (error: NodeJS.ErrnoException | null, address: string | LookupAddress[], family?: number) => void) {
  void publicAddresses(host).then(found => {
    const addresses = found.map(address => ({ address, family: isIP(address) })).filter(a => !options.family || a.family === Number(options.family))
    if (!addresses.length)
      done(Object.assign(new Error(`${host} isn't on the internet`), { code: 'ENOTPUBLIC' }), '') // i18n: as node words its own
    else if (options.all)
      done(null, addresses)
    else
      done(null, addresses[0]!.address, addresses[0]!.family)
  })
}

export interface Outbound {
  method?: 'GET' | 'POST' | 'PUT'
  headers?: Record<string, string>
  /** A stream says its `content-length` in the headers. */
  body?: string | Uint8Array | Readable
  /** For the whole answer, its body too. */
  signal: AbortSignal
  /** An admin chose the address: it may be on this network. */
  internal?: boolean
}

/** `fetch`, never following a redirect, that only reaches the internet unless `internal`. */
export async function outbound(address: string | URL, { internal, ...init }: Outbound): Promise<Response> {
  const { method, headers, body, signal } = init
  const streamed = body instanceof Readable
  // `fetch` sends a stream in chunks whatever its length.
  if (internal && !streamed)
    return fetch(address, { ...init, redirect: 'manual' } as RequestInit)
  const url = new URL(address)
  // A literal address is connected to without a lookup.
  if (!internal && isIP(url.hostname.replace(/^\[|\]$/g, '')) && !await isPublicHost(url.hostname))
    throw new Error(`${url.hostname} isn't on the internet`) // i18n: as node words its own
  return new Promise((resolve, reject) => {
    const length = body !== undefined && !streamed && { 'content-length': String(new Blob([body as string]).size) }
    const req = (url.protocol === 'https:' ? https : http)(url, { method, signal, lookup: internal ? undefined : publicLookup as never, headers: { ...headers, ...length } }, res => {
      const status = res.statusCode ?? 502
      const answer = new Headers()
      for (let i = 0; i < res.rawHeaders.length; i += 2)
        answer.append(res.rawHeaders[i]!, res.rawHeaders[i + 1]!)
      const empty = [101, 204, 205, 304].includes(status)
      if (empty)
        res.resume()
      resolve(new Response(empty ? null : Readable.toWeb(res) as ReadableStream, { status, headers: answer }))
    })
    req.on('error', reject)
    if (streamed)
      body.on('error', error => req.destroy(error)).pipe(req)
    else
      req.end(body)
  })
}
