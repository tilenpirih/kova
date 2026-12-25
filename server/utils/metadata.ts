import { Buffer } from 'node:buffer'

// Pictures people paste into issues keep their pixels but lose what the camera wrote about them: a phone photo's EXIF
// has where it was taken (GPS), when, and the device, and a public repo serves it to anyone. Segments are dropped from
// the file as it is, nothing is decoded or compressed again. A JPEG keeps its orientation (or a photo taken upright
// shows sideways) and every file its colour profile. A phone's video says where it was taken as well. No imports from Nitro: test/metadata.test.ts runs it with node.

/** The picture or video without its metadata; a file this can't follow is returned as it came. */
export function stripMetadata(data: Buffer, type: string) {
  try {
    if (type === 'image/jpeg')
      return stripJpeg(data)
    if (type === 'image/png')
      return stripPng(data)
    if (type === 'image/webp')
      return stripWebp(data)
    if (type === 'video/mp4' || type === 'video/quicktime')
      blankMp4(data, 0, data.length)
  }
  catch {}
  return data
}

/** APP1 (EXIF, XMP), APP13 (Photoshop's IPTC) and comments go; a lone orientation tag takes EXIF's place. */
function stripJpeg(data: Buffer) {
  if (data[0] !== 0xFF || data[1] !== 0xD8)
    return data
  const kept: Buffer[] = [data.subarray(0, 2)]
  let at = 2
  let orientation = 0
  let exifAt = -1
  while (at < data.length) {
    if (data[at] !== 0xFF)
      throw new Error('not a marker')
    const marker = data[at + 1]!
    // The image data from here (start of scan) or the end: copied as it is.
    if (marker === 0xDA || marker === 0xD9) {
      kept.push(data.subarray(at))
      break
    }
    // Fill bytes before a marker: padding, left out.
    if (marker === 0xFF) {
      at += 1
      continue
    }
    // Markers without a length.
    if (marker === 0x01 || (marker >= 0xD0 && marker <= 0xD7)) {
      kept.push(data.subarray(at, at + 2))
      at += 2
      continue
    }
    const end = at + 2 + data.readUInt16BE(at + 2)
    if (end > data.length)
      throw new Error('truncated')
    const segment = data.subarray(at, end)
    if (marker === 0xE1 && segment.subarray(4, 10).toString('latin1') === 'Exif\0\0') {
      orientation ||= exifOrientation(segment.subarray(10))
      exifAt = exifAt < 0 ? kept.length : exifAt
    }
    else if (marker !== 0xE1 && marker !== 0xED && marker !== 0xFE) {
      kept.push(segment)
    }
    at = end
  }
  if (orientation > 1)
    kept.splice(exifAt, 0, orientationApp1(orientation))
  return Buffer.concat(kept)
}

/** The Orientation tag (0x0112) of IFD0 in a TIFF block, 0 if there's none. */
function exifOrientation(tiff: Buffer) {
  const big = tiff.toString('latin1', 0, 2) === 'MM'
  const u16 = (o: number) => big ? tiff.readUInt16BE(o) : tiff.readUInt16LE(o)
  const u32 = (o: number) => big ? tiff.readUInt32BE(o) : tiff.readUInt32LE(o)
  const ifd = u32(4)
  for (let i = 0, n = u16(ifd); i < n; i++) {
    const entry = ifd + 2 + i * 12
    if (u16(entry) === 0x0112)
      return u16(entry + 8)
  }
  return 0
}

/** An APP1 with EXIF's header and nothing but the orientation: big-endian TIFF, one IFD, one SHORT. */
function orientationApp1(orientation: number) {
  const tiff = Buffer.from([0x4D, 0x4D, 0x00, 0x2A, 0, 0, 0, 8, 0, 1, 0x01, 0x12, 0, 3, 0, 0, 0, 1, 0, orientation, 0, 0, 0, 0, 0, 0])
  const head = Buffer.from([0xFF, 0xE1, 0, 0])
  head.writeUInt16BE(2 + 6 + tiff.length, 2)
  return Buffer.concat([head, Buffer.from('Exif\0\0', 'latin1'), tiff])
}

const PNG_METADATA = new Set(['eXIf', 'tEXt', 'zTXt', 'iTXt', 'tIME'])

/** EXIF, text (author, software, comments) and the time chunks go; each chunk keeps its own checksum. */
function stripPng(data: Buffer) {
  if (data.toString('latin1', 1, 4) !== 'PNG')
    return data
  const kept: Buffer[] = [data.subarray(0, 8)]
  for (let at = 8; at < data.length;) {
    const end = at + 12 + data.readUInt32BE(at)
    if (end > data.length)
      throw new Error('truncated')
    if (!PNG_METADATA.has(data.toString('latin1', at + 4, at + 8)))
      kept.push(data.subarray(at, end))
    at = end
  }
  return Buffer.concat(kept)
}

/** The EXIF and XMP chunks go, their flags in VP8X with them, and the RIFF size follows. */
function stripWebp(data: Buffer) {
  if (data.toString('latin1', 0, 4) !== 'RIFF' || data.toString('latin1', 8, 12) !== 'WEBP')
    return data
  const kept: Buffer[] = []
  for (let at = 12; at < data.length;) {
    const size = data.readUInt32LE(at + 4)
    const end = at + 8 + size + (size % 2)
    if (end > data.length)
      throw new Error('truncated')
    const fourcc = data.toString('latin1', at, at + 4)
    if (fourcc === 'VP8X') {
      const chunk = Buffer.from(data.subarray(at, end))
      chunk[8] = chunk[8]! & ~0x0C
      kept.push(chunk)
    }
    else if (fourcc !== 'EXIF' && fourcc !== 'XMP ') {
      kept.push(data.subarray(at, end))
    }
    at = end
  }
  const body = Buffer.concat(kept)
  const head = Buffer.from('RIFF0000WEBP', 'latin1')
  head.writeUInt32LE(body.length + 4, 4)
  return Buffer.concat([head, body])
}

const MP4_FOLDERS = new Set(['moov', 'trak', 'mdia'])
const MP4_METADATA = new Set(['udta', 'meta', 'uuid'])
const MP4_TIMES = new Set(['mvhd', 'tkhd', 'mdhd'])

/**
 * An MP4's or QuickTime's boxes of what the camera noted (place, device, XMP) become empty space and its times zero, in
 * `data` itself: everything stays where it was, as the file says by its position where each picture of it is.
 */
function blankMp4(data: Buffer, from: number, to: number) {
  for (let at = from; at + 8 <= to;) {
    const type = data.toString('latin1', at + 4, at + 8)
    const long = data.readUInt32BE(at) === 1
    const head = long ? 16 : 8
    const size = long ? Number(data.readBigUInt64BE(at + 8)) : data.readUInt32BE(at) || to - at
    const end = at + size
    if (size < head || end > to)
      throw new Error('truncated')
    if (MP4_METADATA.has(type)) {
      data.write('free', at + 4, 'latin1')
      data.fill(0, at + head, end)
    }
    else if (MP4_TIMES.has(type)) {
      // Its version, then when it was made and changed: 32 bits each, or 64.
      data.fill(0, at + head + 4, at + head + 4 + (data[at + head] === 1 ? 16 : 8))
    }
    else if (MP4_FOLDERS.has(type)) {
      blankMp4(data, at + head, end)
    }
    at = end
  }
}
