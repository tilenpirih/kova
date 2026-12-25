import assert from 'node:assert/strict'
import { Buffer } from 'node:buffer'
import { it } from 'node:test'
import { stripMetadata } from '../server/utils/metadata.ts'

const SECRET = 'GPS-SECRET'
const bytes = (...parts: (number[] | string | Buffer)[]) => Buffer.concat(parts.map(p => typeof p === 'string' ? Buffer.from(p, 'latin1') : Buffer.from(p)))
function segment(marker: number, payload: Buffer) {
  const head = Buffer.from([0xFF, marker, 0, 0])
  head.writeUInt16BE(payload.length + 2, 2)
  return Buffer.concat([head, payload])
}

/** A little-endian EXIF block: IFD0 with the orientation and a GPS pointer, a GPS IFD, and a secret after them. */
function exif(orientation: number) {
  const t = Buffer.alloc(56)
  t.write('II', 0, 'latin1')
  t.writeUInt16LE(42, 2)
  t.writeUInt32LE(8, 4)
  t.writeUInt16LE(2, 8)
  t.writeUInt16LE(0x0112, 10)
  t.writeUInt16LE(3, 12)
  t.writeUInt32LE(1, 14)
  t.writeUInt16LE(orientation, 18)
  t.writeUInt16LE(0x8825, 22)
  t.writeUInt16LE(4, 24)
  t.writeUInt32LE(1, 26)
  t.writeUInt32LE(38, 30)
  t.writeUInt16LE(1, 38)
  t.writeUInt16LE(1, 40)
  t.writeUInt16LE(2, 42)
  t.writeUInt32LE(2, 44)
  t.write('N', 48, 'latin1')
  return bytes('Exif\0\0', t, `${SECRET} 46.05N 14.51E`)
}

function jpeg(orientation: number) {
  const scan = bytes([0xFF, 0xDA, 0, 8, 1, 1, 0, 0, 0x3F, 0], [0x12, 0xFF, 0x00, 0x34, 0xFF, 0xD0, 0x56], [0xFF, 0xD9])
  return bytes(
    [0xFF, 0xD8],
    segment(0xE0, bytes('JFIF\0', [1, 1, 0, 0, 1, 0, 1, 0, 0])),
    segment(0xE1, exif(orientation)),
    segment(0xE1, bytes('http://ns.adobe.com/xap/1.0/\0', `<x:xmpmeta>${SECRET}</x:xmpmeta>`)),
    segment(0xE2, bytes('ICC_PROFILE\0', [1, 1], 'profile')),
    segment(0xED, bytes('Photoshop 3.0\0', SECRET)),
    segment(0xFE, bytes(`a comment, ${SECRET}`)),
    segment(0xDB, bytes([0], Buffer.alloc(64, 1))),
    [0xFF, 0xFF],
    segment(0xC0, bytes([8, 0, 16, 0, 16, 1, 1, 0x11, 0])),
    scan,
  )
}

/** The JPEG's markers in order, with the orientation of an EXIF APP1 if there is one. */
function markers(data: Buffer) {
  const found: string[] = []
  for (let at = 2; at < data.length;) {
    const marker = data[at + 1]!
    if (marker === 0xDA)
      return [...found, 'DA']
    const end = at + 2 + data.readUInt16BE(at + 2)
    const s = data.subarray(at, end)
    found.push(marker === 0xE1 && s.toString('latin1', 4, 10) === 'Exif\0\0' ? `E1 orientation ${s.readUInt16BE(10 + 8 + 2 + 8)}` : marker.toString(16).toUpperCase())
    at = end
  }
  return found
}

it('JPEG: EXIF, XMP, IPTC and comments go, the orientation and colour profile stay, the image data is untouched', () => {
  const photo = jpeg(6)
  const out = stripMetadata(photo, 'image/jpeg')
  assert.ok(!out.includes(SECRET))
  assert.deepEqual(markers(out), ['E0', 'E1 orientation 6', 'E2', 'DB', 'C0', 'DA'])
  assert.deepEqual(out.subarray(out.indexOf(Buffer.from([0xFF, 0xDA]))), photo.subarray(photo.indexOf(Buffer.from([0xFF, 0xDA]))))
  // Upright already: no EXIF at all.
  assert.deepEqual(markers(stripMetadata(jpeg(1), 'image/jpeg')), ['E0', 'E2', 'DB', 'C0', 'DA'])
  // A big-endian EXIF reads the same.
  const big = Buffer.from(stripMetadata(jpeg(8), 'image/jpeg'))
  assert.deepEqual(markers(stripMetadata(big, 'image/jpeg')), ['E0', 'E1 orientation 8', 'E2', 'DB', 'C0', 'DA'], 'stripping twice keeps it')
})

it('PNG: EXIF, text and time chunks go, the rest stays in order', () => {
  const chunk = (type: string, data: Buffer | string) => {
    const length = Buffer.alloc(4)
    length.writeUInt32BE(Buffer.from(data).length)
    return bytes(length, type, data, [0, 0, 0, 0])
  }
  const png = bytes([0x89], 'PNG\r\n\x1A\n', chunk('IHDR', Buffer.alloc(13, 1)), chunk('iCCP', 'icc'), chunk('tEXt', `Comment\0${SECRET}`), chunk('eXIf', `MM${SECRET}`), chunk('tIME', Buffer.alloc(7)), chunk('IDAT', 'pixels'), chunk('iTXt', `XML:com.adobe.xmp\0\0\0\0\0${SECRET}`), chunk('IEND', ''))
  const out = stripMetadata(png, 'image/png')
  assert.ok(!out.includes(SECRET))
  const types: string[] = []
  for (let at = 8; at < out.length; at += 12 + out.readUInt32BE(at))
    types.push(out.toString('latin1', at + 4, at + 8))
  assert.deepEqual(types, ['IHDR', 'iCCP', 'IDAT', 'IEND'])
})

it('WebP: the EXIF and XMP chunks and their flags go, the size follows, the picture stays', () => {
  const chunk = (fourcc: string, data: Buffer | string) => {
    const size = Buffer.alloc(4)
    size.writeUInt32LE(Buffer.from(data).length)
    return bytes(fourcc, size, data, Buffer.from(data).length % 2 ? [0] : [])
  }
  const body = bytes('WEBP', chunk('VP8X', bytes([0x2C, 0, 0, 0], Buffer.alloc(6))), chunk('ICCP', 'icc'), chunk('VP8 ', 'frame'), chunk('EXIF', `MM${SECRET}`), chunk('XMP ', `<x>${SECRET}</x>`))
  const size = Buffer.alloc(4)
  size.writeUInt32LE(body.length)
  const out = stripMetadata(bytes('RIFF', size, body), 'image/webp')
  assert.ok(!out.includes(SECRET))
  assert.equal(out.readUInt32LE(4), out.length - 8)
  assert.equal(out[20], 0x20, 'only the ICC flag left')
  assert.ok(out.includes(Buffer.from('VP8 \x05\0\0\0frame', 'latin1')))
})

it('anything else, or a file it can\'t follow, comes back as it was', () => {
  const gif = bytes('GIF89a', SECRET)
  assert.equal(stripMetadata(gif, 'image/gif'), gif)
  const cut = jpeg(6).subarray(0, 30)
  assert.equal(stripMetadata(cut, 'image/jpeg'), cut)
  const notJpeg = bytes('hello')
  assert.equal(stripMetadata(notJpeg, 'image/jpeg'), notJpeg)
})

it('a video keeps its pictures where they are, but not where or when it was taken', () => {
  const box = (type: string, ...parts: (number[] | string | Buffer)[]) => {
    const body = bytes(...parts)
    const head = Buffer.alloc(8)
    head.writeUInt32BE(8 + body.length)
    head.write(type, 4, 'latin1')
    return Buffer.concat([head, body])
  }
  const times = [0, 0, 0, 0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 9, 9, 9]
  const video = bytes(
    box('ftyp', 'isom'),
    box('moov', box('mvhd', times), box('trak', box('tkhd', times), box('mdia', box('mdhd', times), box('minf', 'kept'))), box('udta', box('\xA9xyz', SECRET)), box('meta', SECRET)),
    box('uuid', SECRET),
    box('mdat', 'udta is only bytes here'),
  )
  const size = video.length
  const at = video.indexOf('mdat')
  const out = stripMetadata(Buffer.from(video), 'video/mp4')
  assert.equal(out.length, size)
  assert.equal(out.indexOf('mdat'), at)
  assert.ok(!out.includes(SECRET))
  assert.ok(out.includes('udta is only bytes here') && out.includes('kept'))
  assert.equal(out.indexOf(Buffer.from([1, 2, 3, 4, 5, 6, 7, 8])), -1)
  assert.ok(out.includes(Buffer.from([9, 9, 9, 9])))
  // One cut short comes back as it came, as far as it can be followed.
  assert.equal(stripMetadata(Buffer.from(video.subarray(0, 60)), 'video/mp4').length, 60)
})
