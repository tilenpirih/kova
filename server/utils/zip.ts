import { Buffer } from 'node:buffer'
import { createReadStream } from 'node:fs'
import { stat } from 'node:fs/promises'
import { join } from 'node:path'
import { crc32 } from 'node:zlib'

// A zip of files on disk, streamed: a v3 CI artifact (a folder) for the browser. Stored, not compressed: each file is
// read twice (its CRC first, as the header before it needs it), and nothing is held in memory.
// ponytail: no zip64, so up to 4 GB and 65,535 files; most build outputs are well below. A zip64 record if not.
// No Nitro auto-imports in this file: test/zip.test.ts runs it with plain node.

/** MS-DOS date and time, as zip keeps them. */
function dosTime(date: Date) {
  return {
    time: (date.getUTCHours() << 11) | (date.getUTCMinutes() << 5) | (date.getUTCSeconds() >> 1),
    date: ((date.getUTCFullYear() - 1980) << 9) | ((date.getUTCMonth() + 1) << 5) | date.getUTCDate(),
  }
}

/** The zip of `files` (paths with `/` under `root`) and its length, known ahead for Content-Length. */
export async function zipFiles(root: string, files: string[], modified = new Date()) {
  const entries = await Promise.all(files.map(async path => {
    const full = join(root, ...path.split('/'))
    return { path, full, name: Buffer.from(path), size: (await stat(full)).size }
  }))
  const length = entries.reduce((sum, e) => sum + 30 + 46 + 2 * e.name.length + e.size, 22)
  const { time, date } = dosTime(modified)

  async function* chunks() {
    const central: Buffer[] = []
    let offset = 0
    for (const e of entries) {
      let crc = 0
      for await (const chunk of createReadStream(e.full))
        crc = crc32(chunk as Buffer, crc)
      // Local header: version 2.0, UTF-8 names (bit 11), stored.
      const local = Buffer.alloc(30)
      local.writeUInt32LE(0x04034B50, 0)
      local.writeUInt16LE(20, 4)
      local.writeUInt16LE(0x0800, 6)
      local.writeUInt16LE(time, 10)
      local.writeUInt16LE(date, 12)
      local.writeUInt32LE(crc, 14)
      local.writeUInt32LE(e.size, 18)
      local.writeUInt32LE(e.size, 22)
      local.writeUInt16LE(e.name.length, 26)
      yield local
      yield e.name
      yield* createReadStream(e.full) as AsyncIterable<Buffer>
      const entry = Buffer.alloc(46)
      entry.writeUInt32LE(0x02014B50, 0)
      entry.writeUInt16LE(20, 4)
      entry.writeUInt16LE(20, 6)
      entry.writeUInt16LE(0x0800, 8)
      entry.writeUInt16LE(time, 12)
      entry.writeUInt16LE(date, 14)
      entry.writeUInt32LE(crc, 16)
      entry.writeUInt32LE(e.size, 20)
      entry.writeUInt32LE(e.size, 24)
      entry.writeUInt16LE(e.name.length, 28)
      entry.writeUInt32LE(offset, 42)
      central.push(entry, e.name)
      offset += 30 + e.name.length + e.size
    }
    const directory = Buffer.concat(central)
    const end = Buffer.alloc(22)
    end.writeUInt32LE(0x06054B50, 0)
    end.writeUInt16LE(entries.length, 8)
    end.writeUInt16LE(entries.length, 10)
    end.writeUInt32LE(directory.length, 12)
    end.writeUInt32LE(offset, 16)
    yield directory
    yield end
  }
  return { length, chunks: chunks() }
}
