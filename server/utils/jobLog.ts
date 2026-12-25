import type { FileHandle } from 'node:fs/promises'
import { Buffer } from 'node:buffer'
import { appendFile, mkdir, open, stat } from 'node:fs/promises'
import { dirname } from 'node:path'

// A CI job's log on disk: "<time>\t<text>" a line. Read and written a piece at a time, for a build that prints without
// end is as long as its disk. Plain node: test/jobLog.test.ts.

/** What's kept of one: after this much, the rest is dropped. */
const MAX_LOG = 100 * 1024 * 1024
/** About how much of one goes out at a time. */
const PIECE = 512 * 1024

export async function writeLog(file: string, rows: { time?: string, content?: string }[], max = MAX_LOG) {
  const size = await stat(file).then(s => s.size, () => 0)
  if (size >= max)
    return
  const text = rows.map(r => `${r.time ?? ''}\t${(r.content ?? '').replace(/\r?\n/g, ' ')}\n`).join('')
  const full = size + Buffer.byteLength(text) >= max
  await mkdir(dirname(file), { recursive: true })
  await appendFile(file, full ? `${text}${rows.at(-1)?.time ?? ''}\t::warning::The log is too long: what comes after this isn't kept.\n` : text) // i18n: a log is in its tools' English
}

/** Where line `from` begins. */
async function findLine(log: FileHandle, from: number) {
  const chunk = Buffer.alloc(PIECE)
  for (let at = 0, line = 0; ;) {
    if (line === from)
      return at
    const { bytesRead } = await log.read(chunk, 0, PIECE, at)
    if (!bytesRead)
      return at
    let next = 0
    while (line < from && next < bytesRead) {
      const end = chunk.subarray(0, bytesRead).indexOf(10, next)
      if (end < 0)
        break
      line++
      next = end + 1
    }
    at += line === from ? next : bytesRead
  }
}

/**
 * The next lines of a log from line `from` on, and where in the file the ones after them begin (`at`), which finds
 * them again without counting. No lines: that's all there is so far.
 */
export async function readLog(file: string, from: number, at?: number) {
  const log = await open(file).catch(() => undefined)
  if (!log)
    return { lines: [], at: 0 }
  try {
    const start = at ?? await findLine(log, from)
    for (let size = PIECE; ; size *= 2) {
      const piece = Buffer.alloc(size)
      const { bytesRead } = await log.read(piece, 0, size, start)
      const end = piece.subarray(0, bytesRead).lastIndexOf(10)
      // A line longer than that is read whole.
      if (end < 0 && bytesRead === size)
        continue
      const lines = piece.toString('utf8', 0, Math.max(end, 0)).split('\n').map(line => {
        const tab = line.indexOf('\t')
        return { time: line.slice(0, tab), text: line.slice(tab + 1) }
      })
      return { lines: end < 0 ? [] : lines, at: start + end + 1 }
    }
  }
  finally {
    await log.close()
  }
}
