import { Buffer } from 'node:buffer'
import { createHash, randomBytes } from 'node:crypto'
import { createWriteStream, existsSync } from 'node:fs'
import { link, mkdir, rename, rm, stat } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { pipeline } from 'node:stream/promises'
import { git } from './git.ts'
import { readToken, signToken } from './sign.ts'

// Git LFS: big files live beside the repo instead of in it. A commit holds a small pointer file; the content sits in
// <repo>.git/lfs/objects/ab/cd/<sha256>, the layout git-lfs itself uses, so a rename, transfer, delete or backup of the
// repo takes its objects along. The HTTP side is server/routes/[owner]/[repo]/info/lfs/[...path].ts.
// No Nitro auto-imports in this file: test/lfs.test.ts runs it with plain node.

export const LFS_OID = /^[0-9a-f]{64}$/

export const lfsObjectPath = (repoDir: string, oid: string) => join(repoDir, 'lfs', 'objects', oid.slice(0, 2), oid.slice(2, 4), oid)

// "version https://git-lfs.github.com/spec/v1\noid sha256:<64 hex>\nsize <n>\n", well under 200 bytes.
const POINTER = /^version https:\/\/git-lfs\.github\.com\/spec\/v1\noid sha256:([0-9a-f]{64})\nsize (\d+)\n/m
export const LFS_POINTER_MAX = 200

/** A pointer file's object, or undefined for any other content. */
export function parseLfsPointer(content: Buffer | string) {
  if (content.length > LFS_POINTER_MAX)
    return
  const match = POINTER.exec(content.toString())
  return match?.index === 0 ? { oid: match[1]!, size: Number(match[2]) } : undefined
}

/** The object a pointer file stands for, when this server has it. */
export async function lfsObjectFor(repoDir: string, content: Buffer) {
  const pointer = parseLfsPointer(content)
  const file = pointer && lfsObjectPath(repoDir, pointer.oid)
  return file && (await stat(file).catch(() => undefined))?.isFile() ? { file, size: pointer.size } : undefined
}

export interface LfsObject { oid: string, size: number }

export const hasLfsObject = (dir: string, { oid, size }: LfsObject) => stat(lfsObjectPath(dir, oid)).then(s => s.size === size, () => false)

/**
 * Keeps an object, streamed to a temporary file and hashed on the way: whether it is what its name says (else it isn't
 * kept). `size`: no more than that is read.
 */
export async function saveLfsObject(dir: string, oid: string, content: Iterable<Uint8Array> | AsyncIterable<Uint8Array>, size = Infinity) {
  // Deleted or renamed while its files were still coming: not a folder of that name again.
  if (!existsSync(dir))
    throw new Error(t('The repository isn\'t there any more'))
  const file = lfsObjectPath(dir, oid)
  const temp = `${file}.${randomBytes(6).toString('hex')}.tmp`
  await mkdir(dirname(file), { recursive: true })
  const hash = createHash('sha256')
  let read = 0
  async function* hashed(chunks: AsyncIterable<Uint8Array>) {
    for await (const chunk of chunks) {
      read += chunk.length
      if (read > size)
        return
      hash.update(chunk)
      yield chunk
    }
  }
  try {
    await pipeline(content, hashed, createWriteStream(temp))
    if (hash.digest('hex') !== oid)
      return false
    await rename(temp, file)
    return true
  }
  finally {
    await rm(temp, { force: true })
  }
}

/** Which of these paths `commit`'s .gitattributes give to Git LFS (`filter=lfs`). */
export async function lfsPaths(dir: string, commit: string, paths: string[]) {
  // <path> NUL filter NUL <value> NUL. --source is git 2.40's: an older one leaves a file in git, as if not asked.
  const out = await git(dir, ['check-attr', `--source=${commit}`, '-z', '--stdin', 'filter'], { input: `${paths.join('\0')}\0` }).catch(() => '')
  const parts = out.split('\0')
  return new Set(paths.filter((_, i) => parts[i * 3 + 2] === 'lfs'))
}

/**
 * What git-lfs's clean filter does to a file as it's committed: keeps its content as an object, and gives the pointer
 * to commit. A pointer stays one, an empty file empty.
 */
export async function lfsClean(dir: string, content: Buffer | string) {
  const bytes = Buffer.from(content)
  if (!bytes.length || parseLfsPointer(bytes))
    return content
  const oid = createHash('sha256').update(bytes).digest('hex')
  if (!await hasLfsObject(dir, { oid, size: bytes.length }))
    await saveLfsObject(dir, oid, [bytes])
  return `version https://git-lfs.github.com/spec/v1\noid sha256:${oid}\nsize ${bytes.length}\n`
}

/** Hardlinks one repo's object into another, which may have it already. */
export async function linkLfsObject(from: string, to: string, oid: string) {
  const file = lfsObjectPath(to, oid)
  await mkdir(dirname(file), { recursive: true })
  await link(lfsObjectPath(from, oid), file).catch(() => {})
}

/** The objects that pointers among some commits stand for: which commits, as `git rev-list` takes them (or its stdin). */
export async function lfsPointers(dir: string, commits: string[], input?: string) {
  const options = { maxBuffer: 256 * 1024 * 1024, timeout: 600_000 }
  const small = await git(dir, ['rev-list', '--objects', '--no-object-names', `--filter=blob:limit=${LFS_POINTER_MAX + 1}`, '--filter=object:type=blob', '--filter-provided-objects', ...commits], { ...options, input })
  const shas = small.split('\n').filter(Boolean)
  const found = new Map<string, LfsObject>()
  // 10 MB of them at a time, at most.
  for (let i = 0; i < shas.length; i += 50_000) {
    const contents = await git(dir, ['cat-file', '--batch'], { ...options, input: `${shas.slice(i, i + 50_000).join('\n')}\n` })
    for (const [, oid = '', size] of contents.matchAll(new RegExp(POINTER, 'gm')))
      found.set(oid, { oid, size: Number(size) })
  }
  return [...found.values()]
}

// Transfers carry a short-lived token from the batch call (or from git-lfs-authenticate over SSH), so a push of a
// thousand objects doesn't check a password a thousand times. Signed (sign.ts): any worker takes it, a restart costs
// the client one more batch call.
export const LFS_TOKEN_SECONDS = 3600

export const lfsToken = (userId: number, repoId: number, upload: boolean, now = Date.now()) => signToken(`lfs:${userId}:${repoId}:${upload ? 'upload' : 'download'}`, LFS_TOKEN_SECONDS, now)

/** The user an `Authorization: LFS <token>` header stands for, for this repo and what it was given for only. */
export function readLfsToken(header: string | undefined, repoId: number, now = Date.now()) {
  const [kind, userId, repo, operation] = readToken(/^LFS (\S+)$/.exec(header ?? '')?.[1] ?? '', now)?.split(':') ?? []
  return kind === 'lfs' && Number(repo) === repoId ? { userId: Number(userId), upload: operation === 'upload' } : undefined
}
