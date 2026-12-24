import { Buffer } from 'node:buffer'
import { createHash, randomBytes } from 'node:crypto'
import { link, mkdir, rename, stat, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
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
  const file = lfsObjectPath(dir, oid)
  if (!await stat(file).then(s => s.size === bytes.length, () => false)) {
    // Complete under its name, or not there.
    const temp = `${file}.${randomBytes(6).toString('hex')}.tmp`
    await mkdir(dirname(file), { recursive: true })
    await writeFile(temp, bytes)
    await rename(temp, file)
  }
  return `version https://git-lfs.github.com/spec/v1\noid sha256:${oid}\nsize ${bytes.length}\n`
}

/** Hardlinks one repo's object into another, which may have it already. */
export async function linkLfsObject(from: string, to: string, oid: string) {
  const file = lfsObjectPath(to, oid)
  await mkdir(dirname(file), { recursive: true })
  await link(lfsObjectPath(from, oid), file).catch(() => {})
}

/** The objects that the commits `sha` adds to `dir`'s branches point to. */
export async function lfsObjectsNew(dir: string, sha: string) {
  const options = { maxBuffer: 64 * 1024 * 1024 }
  const small = await git(dir, ['rev-list', '--objects', '--no-object-names', `--filter=blob:limit=${LFS_POINTER_MAX + 1}`, '--filter=object:type=blob', '--filter-provided-objects', sha, '--not', '--branches'], options)
  if (!small)
    return []
  const contents = await git(dir, ['cat-file', '--batch'], { ...options, input: small })
  return [...new Set([...contents.matchAll(new RegExp(POINTER, 'gm'))].map(m => m[1]!))]
}

// Transfers carry a short-lived token from the batch call (or from git-lfs-authenticate over SSH), so a push of a
// thousand objects doesn't check a password a thousand times. Signed (sign.ts): any worker takes it, a restart costs
// the client one more batch call.
export const LFS_TOKEN_SECONDS = 3600

export const lfsToken = (userId: number, repoId: number, now = Date.now()) => signToken(`lfs:${userId}:${repoId}`, LFS_TOKEN_SECONDS, now)

/** The user an `Authorization: LFS <token>` header stands for, for this repo only. */
export function lfsTokenUserId(header: string | undefined, repoId: number, now = Date.now()) {
  const [kind, userId, repo] = readToken(/^LFS (\S+)$/.exec(header ?? '')?.[1] ?? '', now)?.split(':') ?? []
  return kind === 'lfs' && Number(repo) === repoId ? Number(userId) : undefined
}
