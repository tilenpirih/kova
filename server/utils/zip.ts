import { Buffer } from 'node:buffer'
import { createReadStream } from 'node:fs'
import { stat } from 'node:fs/promises'
import { join } from 'node:path'
import { crc32 } from 'node:zlib'

// A zip of files on disk, streamed: a v3 CI artifact (a folder) for the browser. Stored, not compressed: each file is
// read twice (its CRC first, as the header before it needs it), and nothing is held in memory.
// Past 4 GB or 65,535 files the numbers go where zip64 keeps them, and the fields they no longer fit in say so.
// No Nitro auto-imports in this file: test/zip.test.ts runs it with plain node.

const MAX16 = 0xFFFF
const MAX32 = 0xFFFFFFFF

/** MS-DOS date and time, as zip keeps them. */
function dosTime(date: Date) {
  return {
    time: (date.getUTCHours() << 11) | (date.getUTCMinutes() << 5) | (date.getUTCSeconds() >> 1),
    date: ((date.getUTCFullYear() - 1980) << 9) | ((date.getUTCMonth() + 1) << 5) | date.getUTCDate(),
  }
}

/** A header's extra field with the numbers that are too big for the header itself. */
function extra64(numbers: number[]) {
  if (!numbers.length)
    return Buffer.alloc(0)
  const extra = Buffer.alloc(4 + 8 * numbers.length)
  extra.writeUInt16LE(1, 0)
  extra.writeUInt16LE(8 * numbers.length, 2)
  numbers.forEach((n, i) => extra.writeBigUInt64LE(BigInt(n), 4 + 8 * i))
  return extra
}

/**
 * The zip of `files` (paths with `/` under `root`) and its length, known ahead for Content-Length. `big`: from where on
 * a number is written as zip64's (the tests set it low).
 */
export async function zipFiles(root: string, files: string[], modified = new Date(), big = MAX32) {
  let offset = 0
  const entries: { full: string, name: Buffer, size: number, offset: number, local: Buffer, central: Buffer }[] = []
  for (const path of files) {
    const full = join(root, ...path.split('/'))
    const name = Buffer.from(path)
    const { size } = await stat(full)
    // The local header has both sizes there or neither; the directory's only what doesn't fit.
    const local = extra64(size >= big ? [size, size] : [])
    const central = extra64([...(size >= big ? [size, size] : []), ...(offset >= big ? [offset] : [])])
    entries.push({ full, name, size, offset, local, central })
    offset += 30 + name.length + local.length + size
  }
  const directorySize = entries.reduce((sum, e) => sum + 46 + e.name.length + e.central.length, 0)
  const zip64 = entries.length >= Math.min(big, MAX16) || offset >= big || directorySize >= big
  const length = offset + directorySize + (zip64 ? 56 + 20 : 0) + 22
  const { time, date } = dosTime(modified)
  const fit = (n: number) => n >= big ? MAX32 : n

  async function* chunks() {
    const central: Buffer[] = []
    for (const e of entries) {
      let crc = 0
      for await (const chunk of createReadStream(e.full))
        crc = crc32(chunk as Buffer, crc)
      const version = e.central.length ? 45 : 20
      // Local header: UTF-8 names (bit 11), stored.
      const local = Buffer.alloc(30)
      local.writeUInt32LE(0x04034B50, 0)
      local.writeUInt16LE(version, 4)
      local.writeUInt16LE(0x0800, 6)
      local.writeUInt16LE(time, 10)
      local.writeUInt16LE(date, 12)
      local.writeUInt32LE(crc, 14)
      local.writeUInt32LE(fit(e.size), 18)
      local.writeUInt32LE(fit(e.size), 22)
      local.writeUInt16LE(e.name.length, 26)
      local.writeUInt16LE(e.local.length, 28)
      yield local
      yield e.name
      yield e.local
      yield* createReadStream(e.full) as AsyncIterable<Buffer>
      const entry = Buffer.alloc(46)
      entry.writeUInt32LE(0x02014B50, 0)
      entry.writeUInt16LE(version, 4)
      entry.writeUInt16LE(version, 6)
      entry.writeUInt16LE(0x0800, 8)
      entry.writeUInt16LE(time, 12)
      entry.writeUInt16LE(date, 14)
      entry.writeUInt32LE(crc, 16)
      entry.writeUInt32LE(fit(e.size), 20)
      entry.writeUInt32LE(fit(e.size), 24)
      entry.writeUInt16LE(e.name.length, 28)
      entry.writeUInt16LE(e.central.length, 30)
      entry.writeUInt32LE(fit(e.offset), 42)
      central.push(entry, e.name, e.central)
    }
    yield Buffer.concat(central)
    const count = zip64 ? MAX16 : entries.length
    if (zip64) {
      const end = Buffer.alloc(56 + 20)
      end.writeUInt32LE(0x06064B50, 0)
      end.writeBigUInt64LE(44n, 4)
      end.writeUInt16LE(45, 12)
      end.writeUInt16LE(45, 14)
      end.writeBigUInt64LE(BigInt(entries.length), 24)
      end.writeBigUInt64LE(BigInt(entries.length), 32)
      end.writeBigUInt64LE(BigInt(directorySize), 40)
      end.writeBigUInt64LE(BigInt(offset), 48)
      // Its locator: where the record above starts.
      end.writeUInt32LE(0x07064B50, 56)
      end.writeBigUInt64LE(BigInt(offset + directorySize), 64)
      end.writeUInt32LE(1, 72)
      yield end
    }
    const end = Buffer.alloc(22)
    end.writeUInt32LE(0x06054B50, 0)
    end.writeUInt16LE(count, 8)
    end.writeUInt16LE(count, 10)
    end.writeUInt32LE(zip64 ? MAX32 : directorySize, 12)
    end.writeUInt32LE(zip64 ? MAX32 : offset, 16)
    yield end
  }
  return { length, chunks: chunks() }
}
