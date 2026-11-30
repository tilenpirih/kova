import { Buffer } from 'node:buffer'

// Protocol Buffers' binary format, enough for the CI runners' protocol (server/utils/runnerProtocol.ts): a message is
// described as its fields (number, name, kind), encoded from and decoded to a plain object. proto3 rules: scalars at
// their default aren't written, unknown fields are skipped. Timestamps are ISO strings; a google.protobuf.Struct is a
// plain JSON object. ponytail: what that protocol uses (no doubles but in Struct, no packed or signed numbers).
// No Nitro auto-imports in this file: test/protobuf.test.ts runs it with plain node.

export type Kind = 'string' | 'bytes' | 'int64' | 'bool' | 'timestamp' | 'struct' | Schema | { map: Kind }
export interface Field { n: number, name: string, kind: Kind, repeated?: boolean }
export type Schema = Field[]

const TIMESTAMP: Schema = [{ n: 1, name: 'seconds', kind: 'int64' }, { n: 2, name: 'nanos', kind: 'int64' }]

function varint(value: number) {
  const out: number[] = []
  let n = value
  while (n > 127) {
    out.push((n % 128) | 128)
    n = Math.floor(n / 128)
  }
  out.push(n)
  return Buffer.from(out)
}
const tag = (n: number, wire: number) => varint(n * 8 + wire)
const delimited = (n: number, bytes: Buffer) => Buffer.concat([tag(n, 2), varint(bytes.length), bytes])

/** A JSON value as google.protobuf.Value: its oneof member is written even when empty. */
function jsonValue(v: unknown): Buffer {
  if (v === null || v === undefined)
    return Buffer.concat([tag(1, 0), varint(0)])
  if (typeof v === 'number') {
    const double = Buffer.alloc(8)
    double.writeDoubleLE(v)
    return Buffer.concat([tag(2, 1), double])
  }
  if (typeof v === 'string')
    return delimited(3, Buffer.from(v))
  if (typeof v === 'boolean')
    return Buffer.concat([tag(4, 0), varint(v ? 1 : 0)])
  if (Array.isArray(v))
    return delimited(6, Buffer.concat(v.map(x => delimited(1, jsonValue(x)))))
  return delimited(5, struct(v as Record<string, unknown>))
}
function struct(obj: Record<string, unknown>): Buffer {
  return Buffer.concat(Object.entries(obj).map(([k, v]) => delimited(1, Buffer.concat([delimited(1, Buffer.from(k)), delimited(2, jsonValue(v))]))))
}

// A message's schema is an array, and `'map' in []` is true (Array.prototype.map): check for one first.
const isMap = (kind: Kind): kind is { map: Kind } => !Array.isArray(kind) && typeof kind === 'object'
const isDefault = (kind: Kind, v: unknown) => (kind === 'string' && v === '') || (kind === 'int64' && v === 0) || (kind === 'bool' && v === false)

function field(n: number, kind: Kind, v: any): Buffer {
  switch (kind) {
    case 'string': return delimited(n, Buffer.from(String(v)))
    case 'bytes': return delimited(n, Buffer.from(v))
    case 'int64': return Buffer.concat([tag(n, 0), varint(Number(v))])
    case 'bool': return Buffer.concat([tag(n, 0), varint(v ? 1 : 0)])
    case 'struct': return delimited(n, struct(v))
    case 'timestamp': {
      const ms = new Date(v).getTime()
      return delimited(n, encode(TIMESTAMP, { seconds: Math.floor(ms / 1000), nanos: (ms % 1000) * 1e6 }))
    }
    default: return delimited(n, encode(kind as Schema, v))
  }
}

export function encode(schema: Schema, obj: Record<string, any>): Buffer {
  const parts: Buffer[] = []
  for (const f of schema) {
    const v = obj[f.name]
    if (v === undefined || v === null)
      continue
    if (isMap(f.kind)) {
      for (const [key, value] of Object.entries(v))
        parts.push(delimited(f.n, encode([{ n: 1, name: 'key', kind: 'string' }, { n: 2, name: 'value', kind: f.kind.map }], { key, value })))
      continue
    }
    for (const item of f.repeated ? v : [v]) {
      if (f.repeated || !isDefault(f.kind, item))
        parts.push(field(f.n, f.kind, item))
    }
  }
  return Buffer.concat(parts)
}

export function decode(schema: Schema, buf: Buffer): Record<string, any> {
  const out: Record<string, any> = {}
  for (const f of schema) {
    if (f.repeated)
      out[f.name] = []
    else if (isMap(f.kind))
      out[f.name] = {}
  }
  let pos = 0
  const readVarint = () => {
    let value = 0
    let scale = 1
    let byte: number
    do {
      byte = buf[pos++]!
      value += (byte & 127) * scale
      scale *= 128
    } while (byte & 128)
    return value
  }
  while (pos < buf.length) {
    const key = readVarint()
    const n = Math.floor(key / 8)
    const wire = key % 8
    let raw: number | Buffer
    if (wire === 0) {
      raw = readVarint()
    }
    else if (wire === 2) {
      const length = readVarint()
      raw = buf.subarray(pos, pos + length)
      pos += length
    }
    else if (wire === 1 || wire === 5) {
      pos += wire === 1 ? 8 : 4
      continue
    }
    else {
      throw new Error(`Unsupported wire type ${wire}`)
    }
    const f = schema.find(x => x.n === n)
    if (!f)
      continue
    let value: unknown
    if (isMap(f.kind)) {
      const entry = decode([{ n: 1, name: 'key', kind: 'string' }, { n: 2, name: 'value', kind: f.kind.map }], raw as Buffer)
      out[f.name][entry.key ?? ''] = entry.value ?? (f.kind.map === 'string' ? '' : {})
      continue
    }
    if (f.kind === 'struct')
      throw new Error('Decoding a Struct isn\'t supported')
    if (f.kind === 'timestamp') {
      const t = decode(TIMESTAMP, raw as Buffer)
      value = new Date((t.seconds ?? 0) * 1000 + Math.floor((t.nanos ?? 0) / 1e6)).toISOString()
    }
    else {
      value = f.kind === 'string'
        ? (raw as Buffer).toString()
        : f.kind === 'bytes' ? Buffer.from(raw as Buffer) : f.kind === 'int64' ? raw : f.kind === 'bool' ? raw !== 0 : decode(f.kind as Schema, raw as Buffer)
    }
    if (f.repeated)
      out[f.name].push(value)
    else
      out[f.name] = value
  }
  return out
}
