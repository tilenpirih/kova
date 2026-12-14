import assert from 'node:assert/strict'
import { Buffer } from 'node:buffer'
import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { it } from 'node:test'
import { crc32 } from 'node:zlib'
import { zipFiles } from '../server/utils/zip.ts'

/** The entries a zip's central directory lists, each read back through its local header. */
function readZip(zip: Buffer) {
  const end = zip.lastIndexOf(Buffer.from([0x50, 0x4B, 0x05, 0x06]))
  const count = zip.readUInt16LE(end + 10)
  let at = zip.readUInt32LE(end + 16)
  const entries: { name: string, data: Buffer, crc: number }[] = []
  for (let i = 0; i < count; i++) {
    assert.equal(zip.readUInt32LE(at), 0x02014B50)
    const crc = zip.readUInt32LE(at + 16)
    const size = zip.readUInt32LE(at + 24)
    const nameLength = zip.readUInt16LE(at + 28)
    const offset = zip.readUInt32LE(at + 42)
    const name = zip.subarray(at + 46, at + 46 + nameLength).toString()
    assert.equal(zip.readUInt32LE(offset), 0x04034B50)
    assert.equal(zip.readUInt32LE(offset + 14), crc, 'the local header has the same CRC')
    const start = offset + 30 + zip.readUInt16LE(offset + 26)
    entries.push({ name, data: zip.subarray(start, start + size), crc })
    at += 46 + nameLength
  }
  return entries
}

it('zips a folder: every file, its CRC, its length known ahead', async () => {
  const root = mkdtempSync(join(tmpdir(), 'kova-zip-'))
  try {
    mkdirSync(join(root, 'dist', 'ünïcode'), { recursive: true })
    const files = {
      'dist/app.js': 'console.log("hi")\n',
      'dist/ünïcode/čšž.txt': 'Slovenščina\n',
      'empty.txt': '',
      'big.bin': Buffer.alloc(300_000, 7),
    }
    for (const [path, content] of Object.entries(files))
      writeFileSync(join(root, path), content)
    const { length, chunks } = await zipFiles(root, Object.keys(files), new Date('2026-12-13T10:20:30Z'))
    const parts: Buffer[] = []
    for await (const chunk of chunks)
      parts.push(chunk)
    const zip = Buffer.concat(parts)
    assert.equal(zip.length, length)
    const entries = readZip(zip)
    assert.deepEqual(entries.map(e => e.name), Object.keys(files))
    for (const e of entries) {
      const want = Buffer.from(files[e.name as keyof typeof files])
      assert.deepEqual(e.data, want, e.name)
      assert.equal(e.crc, crc32(want), e.name)
    }
    // A real unzip agrees, where there is one.
    const file = join(root, 'out.zip')
    writeFileSync(file, zip)
    let tested = ''
    try {
      tested = execFileSync('unzip', ['-t', file], { encoding: 'utf8' })
    }
    catch (error) {
      if ((error as { code?: string }).code !== 'ENOENT')
        throw error
    }
    if (tested)
      assert.match(tested, /No errors detected/)
  }
  finally {
    rmSync(root, { recursive: true, force: true })
  }
})
